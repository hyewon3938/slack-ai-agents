import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  queryRecurrenceById,
  updateRecurrence,
  validateCategoryOwnership,
  type RecurrenceUpdate,
} from '@/features/schedule/lib/queries';
import {
  normalizeRecurrencePattern,
  validateRecurrencePattern,
  validateScheduleTimes,
  type RecurrenceKind,
} from '@/features/schedule/lib/types';
import { parseRouteId, validateFields } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const id = parseRouteId((await params).id);
    if (id === null) return NextResponse.json({ error: '잘못된 ID' }, { status: 400 });
    const data = await queryRecurrenceById(userId, id);
    if (!data) {
      return NextResponse.json({ error: '반복 일정을 찾을 수 없어' }, { status: 404 });
    }
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: '반복 일정 조회 실패' }, { status: 500 });
  }
}

/**
 * 반복 규칙 고치기. 내용·규칙·paused 어느 열이 바뀌어도 DB 트리거가 오늘 이후 손대지 않은 회차를
 * 다시 맞춘다. paused=true는 반복 끝내기, false는 다시 시작이다(ADR-0073).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const id = parseRouteId((await params).id);
    if (id === null) return NextResponse.json({ error: '잘못된 ID' }, { status: 400 });
    const body = (await request.json()) as {
      title?: string;
      category_id?: number | null;
      memo?: string | null;
      important?: boolean;
      start_time?: string | null;
      end_time?: string | null;
      kind?: unknown;
      weekdays?: unknown;
      month_day?: unknown;
      paused?: unknown;
    };

    if (body.title !== undefined && !body.title?.trim()) {
      return NextResponse.json({ error: '제목을 입력해줘' }, { status: 400 });
    }

    const lengthError = validateFields([
      [body.title, 'title'],
      [body.memo, 'memo'],
    ]);
    if (lengthError) {
      return NextResponse.json({ error: lengthError }, { status: 400 });
    }

    const update: RecurrenceUpdate = {};

    // 종류와 요일·날짜는 함께 받아 종류에 맞지 않는 값을 비운다(DB CHECK와 같은 조건).
    if (body.kind !== undefined) {
      const patternError = validateRecurrencePattern(body);
      if (patternError) {
        return NextResponse.json({ error: patternError }, { status: 400 });
      }
      Object.assign(
        update,
        normalizeRecurrencePattern({
          kind: body.kind as RecurrenceKind,
          weekdays: body.weekdays,
          month_day: body.month_day,
        }),
      );
    } else if (body.weekdays !== undefined || body.month_day !== undefined) {
      return NextResponse.json(
        { error: '반복 요일이나 날짜는 반복 종류와 함께 보내야 해' },
        { status: 400 },
      );
    }

    const timeError = validateScheduleTimes(body);
    if (timeError) {
      return NextResponse.json({ error: timeError }, { status: 400 });
    }
    // 시작 시각을 지우면 끝 시각도 지우고, 끝 시각은 시작 시각과 함께 받는다(일정 PATCH와 같다).
    if (body.start_time === null && body.end_time === undefined) {
      body.end_time = null;
    }
    if (body.end_time != null && body.start_time === undefined) {
      return NextResponse.json({ error: '끝 시각은 시작 시각과 함께 보내야 해' }, { status: 400 });
    }
    // 회차는 하루 일정이라 끝 시각이 시작 시각보다 앞설 수 없다
    if (
      typeof body.start_time === 'string' &&
      typeof body.end_time === 'string' &&
      body.end_time < body.start_time
    ) {
      return NextResponse.json({ error: '끝 시각은 시작 시각 이후여야 해' }, { status: 400 });
    }

    if (body.important !== undefined && typeof body.important !== 'boolean') {
      return NextResponse.json({ error: '중요 표시 값이 잘못됐어' }, { status: 400 });
    }
    if (body.paused !== undefined && typeof body.paused !== 'boolean') {
      return NextResponse.json({ error: '반복 끝내기 값이 잘못됐어' }, { status: 400 });
    }

    if (body.category_id != null) {
      if (!Number.isInteger(body.category_id) || body.category_id <= 0) {
        return NextResponse.json({ error: '카테고리 값이 잘못됐어' }, { status: 400 });
      }
      const ok = await validateCategoryOwnership(userId, body.category_id);
      if (!ok) {
        return NextResponse.json({ error: '카테고리를 찾을 수 없어' }, { status: 400 });
      }
    }

    if (body.title !== undefined) update.title = body.title.trim();
    if (body.category_id !== undefined) update.category_id = body.category_id;
    if (body.memo !== undefined) update.memo = body.memo?.trim() ? body.memo.trim() : null;
    if (body.important !== undefined) update.important = body.important;
    if (body.start_time !== undefined) update.start_time = body.start_time;
    if (body.end_time !== undefined) update.end_time = body.end_time;
    if (body.paused !== undefined) update.paused = body.paused;

    const data = await updateRecurrence(userId, id, update);
    if (!data) {
      return NextResponse.json({ error: '반복 일정을 찾을 수 없어' }, { status: 404 });
    }
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: '반복 일정 수정 실패' }, { status: 500 });
  }
}

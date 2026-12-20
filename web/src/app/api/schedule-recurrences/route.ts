import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  createRecurrence,
  queryRecurrences,
  validateCategoryOwnership,
} from '@/features/schedule/lib/queries';
import {
  normalizeRecurrencePattern,
  validateRecurrencePattern,
  validateScheduleTimes,
  type RecurrenceKind,
} from '@/features/schedule/lib/types';
import { isISODate, validateFields } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/** 반복 규칙 목록. 회차 카드의 반복 표시와 회차 수정 폼이 쓴다 (#708) */
export async function GET() {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const data = await queryRecurrences(userId);
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: '반복 일정 조회 실패' }, { status: 500 });
  }
}

/**
 * 반복 규칙 만들기. 회차는 규칙을 INSERT하면 DB 트리거가 시작일부터 다음 달 말까지 만든다(ADR-0073).
 */
export async function POST(request: Request) {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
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
      start_date?: unknown;
    };

    if (!body.title?.trim()) {
      return NextResponse.json({ error: '제목을 입력해줘' }, { status: 400 });
    }

    const lengthError = validateFields([
      [body.title, 'title'],
      [body.memo, 'memo'],
    ]);
    if (lengthError) {
      return NextResponse.json({ error: lengthError }, { status: 400 });
    }

    if (!isISODate(body.start_date)) {
      return NextResponse.json({ error: '시작일이 잘못됐어' }, { status: 400 });
    }

    const patternError = validateRecurrencePattern(body);
    if (patternError) {
      return NextResponse.json({ error: patternError }, { status: 400 });
    }

    const timeError = validateScheduleTimes(body);
    if (timeError) {
      return NextResponse.json({ error: timeError }, { status: 400 });
    }
    if (body.end_time != null && body.start_time == null) {
      return NextResponse.json(
        { error: '끝 시각은 시작 시각이 있을 때만 넣을 수 있어' },
        { status: 400 },
      );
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

    if (body.category_id != null) {
      if (!Number.isInteger(body.category_id) || body.category_id <= 0) {
        return NextResponse.json({ error: '카테고리 값이 잘못됐어' }, { status: 400 });
      }
      const ok = await validateCategoryOwnership(userId, body.category_id);
      if (!ok) {
        return NextResponse.json({ error: '카테고리를 찾을 수 없어' }, { status: 400 });
      }
    }

    const pattern = normalizeRecurrencePattern({
      kind: body.kind as RecurrenceKind,
      weekdays: body.weekdays,
      month_day: body.month_day,
    });

    const data = await createRecurrence(userId, {
      title: body.title.trim(),
      category_id: body.category_id ?? null,
      memo: body.memo?.trim() ? body.memo.trim() : null,
      important: body.important ?? false,
      start_time: body.start_time ?? null,
      end_time: body.end_time ?? null,
      ...pattern,
      start_date: body.start_date,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '반복 일정 생성 실패' }, { status: 500 });
  }
}

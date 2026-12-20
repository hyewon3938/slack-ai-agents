import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  createSchedule,
  validateCategoryOwnership,
  querySchedulesByRange,
  queryBacklogSchedules,
  queryOverdueSchedules,
} from '@/features/schedule/lib/queries';
import { isValidStatus, validateScheduleTimes } from '@/features/schedule/lib/types';
import { validateFields } from '@/lib/validation';
import { getTodayISO } from '@/lib/kst';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const backlog = searchParams.get('backlog');
    const overdue = searchParams.get('overdue');
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    // 밀린 일 (#711). 오늘은 서버의 KST 날짜로 정해 봇 집계와 같은 날을 기준으로 삼는다
    if (overdue === 'true') {
      const data = await queryOverdueSchedules(userId, getTodayISO());
      return NextResponse.json({ data });
    }

    if (backlog === 'true') {
      const data = await queryBacklogSchedules(userId);
      return NextResponse.json({ data });
    }

    if (from && to) {
      const data = await querySchedulesByRange(userId, from, to);
      return NextResponse.json({ data });
    }

    return NextResponse.json({ error: 'from/to 또는 backlog 파라미터 필요' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: '일정 조회 실패' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      title?: string;
      date?: string | null;
      end_date?: string | null;
      status?: string;
      category_id?: number | null;
      memo?: string | null;
      important?: boolean;
      start_time?: string | null;
      end_time?: string | null;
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

    if (body.status !== undefined && !isValidStatus(body.status)) {
      return NextResponse.json({ error: '유효하지 않은 상태값이야' }, { status: 400 });
    }

    const timeError = validateScheduleTimes(body);
    if (timeError) {
      return NextResponse.json({ error: timeError }, { status: 400 });
    }
    if (body.end_time != null && body.start_time == null) {
      return NextResponse.json({ error: '끝 시각은 시작 시각이 있을 때만 넣을 수 있어' }, { status: 400 });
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

    const data = await createSchedule(userId, {
      title: body.title.trim(),
      date: body.date,
      end_date: body.end_date,
      status: body.status,
      category_id: body.category_id ?? null,
      memo: body.memo,
      important: body.important,
      start_time: body.start_time ?? null,
      end_time: body.end_time ?? null,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '일정 생성 실패' }, { status: 500 });
  }
}

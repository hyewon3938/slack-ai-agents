import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { bulkUpdateSchedules } from '@/features/schedule/lib/queries';
import { parseBulkUpdates } from '@/features/schedule/lib/overdue';

export const dynamic = 'force-dynamic';

/** 여러 일정의 날짜·상태를 한 번에 바꾼다 (#711 밀린 일 일괄 적용과 되돌리기) */
export async function PATCH(request: Request) {
  const userId = await requireAuth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const parsed = parseBulkUpdates(await request.json());
    if ('error' in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const ids = await bulkUpdateSchedules(userId, parsed.updates);
    return NextResponse.json({ data: { ids } });
  } catch {
    return NextResponse.json({ error: '일정 일괄 변경 실패' }, { status: 500 });
  }
}

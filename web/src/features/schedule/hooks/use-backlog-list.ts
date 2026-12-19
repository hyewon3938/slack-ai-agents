'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import { sendJson } from '@/lib/send-json';

/**
 * 일 보기 옆 백로그 목록 — 날짜 없는 일정만 가져오고 "이 날로" 지정을 처리한다.
 * 백로그 페이지 전체 기능(수정·삭제·그룹)은 useBacklog가 맡는다.
 */
export function useBacklogList(enabled: boolean, onAssigned: () => void | Promise<void>) {
  const [items, setItems] = useState<ScheduleRow[]>([]);

  const fetchItems = useCallback(async () => {
    try {
      const res = await fetch('/api/schedules?backlog=true');
      if (res.ok) {
        const data = (await res.json()) as { data: ScheduleRow[] };
        setItems(data.data);
      }
    } catch {
      // 네트워크 에러 무시 — 다음 열람 때 다시 시도
    }
  }, []);

  useEffect(() => {
    if (enabled) fetchItems();
  }, [enabled, fetchItems]);

  const assignDate = useCallback(
    async (id: number, date: string) => {
      const prev = items;
      setItems((list) => list.filter((s) => s.id !== id));
      try {
        const res = await sendJson(`/api/schedules/${id}`, 'PATCH', { date, status: 'todo' });
        if (!res.ok) throw new Error('assign failed');
        await onAssigned();
      } catch {
        setItems(prev);
        alert('날짜 지정에 실패했어');
      }
    },
    [items, onAssigned],
  );

  return { items, assignDate, refresh: fetchItems };
}

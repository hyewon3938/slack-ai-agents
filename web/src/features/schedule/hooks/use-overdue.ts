'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { sendJson } from '@/lib/send-json';
import { getTodayISO } from '@/lib/kst';
import { withRo, type ScheduleRow } from '@/features/schedule/lib/types';
import {
  BULK_UPDATE_LIMIT,
  buildOverdueUpdates,
  groupOverdue,
  type BulkScheduleUpdate,
  type OverdueAction,
  type OverdueItem,
  type OverdueRow,
} from '@/features/schedule/lib/overdue';

const TOAST_DURATION_MS = 5_000;

/** 묶음 적용 직후 화면 아래에 띄우는 알림. undo가 있으면 되돌리기 버튼을 그린다 */
export interface OverdueToastState {
  id: number;
  /** 굵게 보여 줄 앞부분. "3개" */
  count: string;
  /** 뒷부분. "를 오늘로 옮겼어" */
  message: string;
  undo: BulkScheduleUpdate[] | null;
}

interface UseOverdueOptions {
  /** 캘린더가 받아 둔 일정. 내용이 바뀌면 밀린 일도 다시 받는다 */
  schedules: ScheduleRow[];
  /** 묶음 적용 뒤 캘린더 일정을 다시 받는다 */
  onChanged: () => Promise<void> | void;
}

/** 동작을 알림 문구로. "오늘로 옮겼어", "12/23으로 옮겼어" */
function describeAction(action: OverdueAction, today: string): string {
  if (action.kind === 'cancel') return '취소했어';
  if (action.kind === 'backlog') return '백로그로 옮겼어';
  if (action.date === today) return '오늘로 옮겼어';
  if (action.date === format(addDays(parseISO(today), 1), 'yyyy-MM-dd')) return '내일로 옮겼어';
  return `${withRo(format(parseISO(action.date), 'M/d'))} 옮겼어`;
}

/** 한 번에 보낼 수 있는 수를 넘으면 나눠 보낸다 */
async function sendBulk(updates: BulkScheduleUpdate[]): Promise<boolean> {
  for (let i = 0; i < updates.length; i += BULK_UPDATE_LIMIT) {
    const res = await sendJson('/api/schedules/bulk', 'PATCH', {
      updates: updates.slice(i, i + BULK_UPDATE_LIMIT),
    });
    if (!res.ok) return false;
  }
  return true;
}

/** 캘린더 헤더의 밀린 일 버튼과 패널 상태 (#711) */
export function useOverdue({ schedules, onChanged }: UseOverdueOptions) {
  const [rows, setRows] = useState<OverdueRow[]>([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<OverdueToastState | null>(null);

  const fetchOverdue = useCallback(async () => {
    try {
      const res = await fetch('/api/schedules?overdue=true');
      if (!res.ok) return;
      const data = (await res.json()) as { data: OverdueRow[] };
      setRows(data.data);
    } catch {
      // 다음 갱신 때 다시 받는다
    }
  }, []);

  // 캘린더 목록은 15초마다 새 배열로 바뀌므로, 내용이 바뀐 때만 다시 받는다
  const scheduleKey = useMemo(
    () => schedules.map((s) => `${s.id}:${s.status}:${s.date}:${s.end_date}`).join(','),
    [schedules],
  );
  useEffect(() => {
    void fetchOverdue();
  }, [fetchOverdue, scheduleKey]);

  useEffect(() => {
    if (open) void fetchOverdue();
  }, [open, fetchOverdue]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const items = useMemo(() => groupOverdue(rows), [rows]);

  const finish = useCallback(async () => {
    await Promise.all([fetchOverdue(), onChanged()]);
  }, [fetchOverdue, onChanged]);

  const apply = useCallback(
    async (action: OverdueAction, selected: OverdueItem[]): Promise<boolean> => {
      if (selected.length === 0) return false;
      const { updates, undo } = buildOverdueUpdates(selected, action);
      const ok = await sendBulk(updates);
      if (!ok) {
        setToast({ id: Date.now(), count: '', message: '바꾸지 못했어. 다시 해 줘', undo: null });
        await finish();
        return false;
      }
      const changed = new Set(updates.map((u) => u.id));
      setRows((prev) => prev.filter((r) => !changed.has(r.id)));
      setToast({
        id: Date.now(),
        count: `${selected.length}개`,
        message: `를 ${describeAction(action, getTodayISO())}`,
        undo,
      });
      await finish();
      return true;
    },
    [finish],
  );

  const undoLast = useCallback(async () => {
    const undo = toast?.undo;
    if (!undo) return;
    setToast(null);
    const ok = await sendBulk(undo);
    setToast({
      id: Date.now(),
      count: '',
      message: ok ? '되돌렸어' : '되돌리지 못했어',
      undo: null,
    });
    await finish();
  }, [toast, finish]);

  return {
    items,
    count: items.length,
    open,
    setOpen,
    apply,
    toast,
    undoLast,
    dismissToast: () => setToast(null),
  };
}

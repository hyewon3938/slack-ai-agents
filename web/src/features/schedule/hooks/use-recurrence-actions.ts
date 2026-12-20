'use client';

/** 반복 규칙 만들기, 회차 저장, 반복 끝내기·다시 시작 (#708). 저장에 실패하면 throw해서 폼이 열린 채 알린다. */
import { useCallback } from 'react';
import type { OccurrenceSubmit, ScheduleRow } from '@/features/schedule/lib/types';
import { isOccurrenceContentChanged } from '@/features/schedule/lib/types';
import type { RecurrenceInput } from '@/features/schedule/lib/queries';
import { getTodayISO } from '@/lib/kst';
import { sendJson } from '@/lib/send-json';

async function sendOrThrow(url: string, method: 'POST' | 'PATCH', body: unknown): Promise<void> {
  const res = await sendJson(url, method, body);
  if (res.ok) return;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(data.error ?? '저장에 실패했어');
}

/**
 * 회차 저장에 보낼 요청을 정한다.
 * - 이 일정만: 일정 PATCH. 값이 바뀌면 DB가 회차를 손댄 회차로 표시한다
 * - 앞으로 모든 반복: 규칙 PATCH에 내용 열을 넣는다. DB가 오늘 이후 손대지 않은 회차를 규칙대로 맞추므로,
 *   편집 중인 회차가 이미 손댄 회차이거나 지난 날짜일 때만 일정 PATCH도 보낸다
 * - 날짜·상태가 바뀌었으면 범위와 관계없이 일정 PATCH를 보낸다
 */
export function planOccurrenceSave(
  s: ScheduleRow,
  { data, scope, pattern }: OccurrenceSubmit,
  today: string,
): { schedule: Partial<ScheduleRow> | null; rule: Record<string, unknown> | null } {
  const contentChanged = isOccurrenceContentChanged(s, data);
  const dateOrStatusChanged =
    data.date !== s.date ||
    data.status !== s.status ||
    (data.end_date ?? null) !== (s.end_date ?? null);

  const rule: Record<string, unknown> = {};
  if (pattern) {
    rule.kind = pattern.kind;
    rule.weekdays = pattern.kind === 'weekly' ? pattern.weekdays : null;
    rule.month_day = pattern.kind === 'monthly' ? pattern.month_day : null;
  }
  // 바꾼 열만 규칙에 넣는다. 손댄 회차나 지난 회차는 규칙과 값이 다를 수 있어서,
  // 회차 값을 통째로 보내면 사용자가 바꾸지 않은 값까지 규칙에 들어간다
  if (scope === 'all' && contentChanged) {
    if (data.title !== s.title) rule.title = data.title;
    if ((data.category_id ?? null) !== (s.category_id ?? null))
      rule.category_id = data.category_id ?? null;
    if ((data.memo ?? null) !== (s.memo ?? null)) rule.memo = data.memo ?? null;
    if (!!data.important !== !!s.important) rule.important = !!data.important;
    // 규칙 API는 끝 시각을 시작 시각과 함께 받으므로 둘 중 하나만 바뀌어도 둘 다 보낸다
    if (
      (data.start_time ?? null) !== (s.start_time ?? null) ||
      (data.end_time ?? null) !== (s.end_time ?? null)
    ) {
      rule.start_time = data.start_time ?? null;
      rule.end_time = data.end_time ?? null;
    }
  }

  const ruleWontReach = !!s.occurrence_touched || (s.occurrence_date ?? s.date ?? today) < today;
  const patchSchedule =
    dateOrStatusChanged || (contentChanged && (scope !== 'all' || ruleWontReach));

  return {
    schedule: patchSchedule ? data : null,
    rule: Object.keys(rule).length > 0 ? rule : null,
  };
}

export function useRecurrenceActions({
  editingSchedule,
  fetchData,
}: {
  editingSchedule: ScheduleRow | null;
  fetchData: () => Promise<void>;
}) {
  const createRecurrence = useCallback(
    async (input: RecurrenceInput) => {
      await sendOrThrow('/api/schedule-recurrences', 'POST', input);
      await fetchData();
    },
    [fetchData],
  );

  const submitOccurrence = useCallback(
    async (input: OccurrenceSubmit) => {
      const s = editingSchedule;
      if (!s || s.recurrence_id == null) return;
      const plan = planOccurrenceSave(s, input, getTodayISO());
      try {
        // 일정을 먼저 고쳐야 손댄 회차가 되어 규칙 변경에 지워지거나 덮이지 않는다
        if (plan.schedule) await sendOrThrow(`/api/schedules/${s.id}`, 'PATCH', plan.schedule);
        if (plan.rule)
          await sendOrThrow(`/api/schedule-recurrences/${s.recurrence_id}`, 'PATCH', plan.rule);
      } finally {
        await fetchData();
      }
    },
    [editingSchedule, fetchData],
  );

  const setPaused = useCallback(
    async (paused: boolean) => {
      const id = editingSchedule?.recurrence_id;
      if (id == null) return;
      await sendOrThrow(`/api/schedule-recurrences/${id}`, 'PATCH', { paused });
      await fetchData();
    },
    [editingSchedule, fetchData],
  );

  return {
    createRecurrence,
    submitOccurrence,
    endRecurrence: useCallback(() => setPaused(true), [setPaused]),
    resumeRecurrence: useCallback(() => setPaused(false), [setPaused]),
  };
}

'use client';

/** 캘린더 화면의 반복 규칙 목록을 카드까지 내려 주는 context. 회차 카드가 자기 규칙을 찾아 반복 표시를 그린다 (#708) */
import { createContext, useContext } from 'react';
import type { RecurrenceRow, ScheduleRow } from '@/features/schedule/lib/types';

const RecurrenceContext = createContext<ReadonlyMap<number, RecurrenceRow>>(new Map());

export const RecurrenceProvider = RecurrenceContext.Provider;

/** 회차면 그 규칙을, 회차가 아니거나 규칙을 아직 못 받았으면 null */
export function useScheduleRecurrence(
  schedule: Pick<ScheduleRow, 'recurrence_id'>,
): RecurrenceRow | null {
  const map = useContext(RecurrenceContext);
  return schedule.recurrence_id != null ? (map.get(schedule.recurrence_id) ?? null) : null;
}

/** 두 화살표가 도는 반복 아이콘. 시안의 ↻ 표시 */
export function RepeatIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0 fill-none stroke-current`}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M17 2.5l3.5 3.5L17 9.5M20.5 6H8a4.5 4.5 0 0 0-4.5 4.5V12M7 21.5L3.5 18 7 14.5M3.5 18H16a4.5 4.5 0 0 0 4.5-4.5V12" />
    </svg>
  );
}

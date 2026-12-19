'use client';

import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import { compareSchedulePriority } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { ScheduleCard } from './schedule-card';
import { PillarBox, coversDate } from './day-view';

interface DayDetailPanelProps {
  dateStr: string;
  schedules: ScheduleRow[];
  categories: CategoryRow[];
  onScheduleClick: (schedule: ScheduleRow) => void;
  onStatusChange: (id: number, status: string) => void;
  onClose: () => void;
  /** panel은 월간 오른쪽 칸, sheet는 폰 바텀시트 */
  variant?: 'panel' | 'sheet';
}

/** 월 보기에서 날짜를 고르면 보여 주는 그 날의 일정 목록 */
export function DayDetailPanel({
  dateStr,
  schedules,
  categories,
  onScheduleClick,
  onStatusChange,
  onClose,
  variant = 'panel',
}: DayDetailPanelProps) {
  const date = new Date(dateStr + 'T12:00:00+09:00');
  const daySchedules = schedules
    .filter((s) => coversDate(s, dateStr))
    .sort((a, b) => compareSchedulePriority(a, b, categories));
  const isSheet = variant === 'sheet';

  return (
    <div className={`flex flex-col bg-surface ${isSheet ? '' : 'h-full border-l border-border'}`}>
      <div
        className={`flex items-center justify-between border-b border-border ${
          isSheet ? 'px-5 pb-2.5' : 'px-4 pt-3.5 pb-3'
        }`}
      >
        <h4 className="flex items-center gap-2 text-[15px] font-bold text-text">
          {format(date, 'M월 d일 EEEE', { locale: ko })}
          <PillarBox dateStr={dateStr} small />
        </h4>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="inline-flex h-8 w-8 items-center justify-center rounded-control text-text-subtle transition hover:bg-surface-muted hover:text-text"
        >
          <svg
            width={18}
            height={18}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-4 py-3">
        {daySchedules.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-text-subtle">일정 없음</p>
        ) : (
          daySchedules.map((s) => (
            <ScheduleCard
              key={s.id}
              schedule={s}
              categories={categories}
              onStatusChange={onStatusChange}
              onClick={onScheduleClick}
            />
          ))
        )}
      </div>
    </div>
  );
}

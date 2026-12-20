'use client';

import { useState } from 'react';
import {
  NEXT_STATUS,
  formatRecurrence,
  formatScheduleTime,
  isMultiDaySchedule,
} from '@/features/schedule/lib/types';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { getCategoryVars } from '@/lib/types';
import { getTodayISO } from '@/lib/kst';
import { isOverdueSchedule } from '@/features/schedule/lib/overdue';
import { StatusBadge } from './status-badge';
import { CategoryBadge } from './category-badge';
import { STATUS_BG } from './status-bg';
import { RepeatIcon, useScheduleRecurrence } from './recurrence-context';

interface ScheduleCardProps {
  schedule: ScheduleRow;
  categories: CategoryRow[];
  onStatusChange?: (id: number, status: string) => void;
  onClick?: (schedule: ScheduleRow) => void;
  /** 월간 칸의 한 줄 칩 */
  compact?: boolean;
  /** 일간 화면처럼 넓은 자리의 이벤트 */
  large?: boolean;
  /** 기간 막대 안의 카드 — 하위 카테고리는 3칸 이상일 때만 표시 */
  spanCols?: number;
  action?: React.ReactNode;
}

export function CalendarIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0 fill-none stroke-current stroke-2 opacity-70`}
      aria-hidden
    >
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function CheckIcon({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} fill-none stroke-current stroke-[3]`}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

const CHECK_STYLES: Record<string, string> = {
  todo: 'border-border-strong bg-surface hover:border-text-muted',
  'in-progress': 'border-text-muted bg-surface',
  done: 'border-accent bg-accent text-accent-fg',
  cancelled: 'border-dashed border-border-strong bg-surface hover:border-text-muted',
};

export function ScheduleCard({
  schedule,
  categories,
  onStatusChange,
  onClick,
  compact,
  large,
  spanCols,
  action,
}: ScheduleCardProps) {
  const [memoExpanded, setMemoExpanded] = useState(false);
  const recurrence = useScheduleRecurrence(schedule);
  const isOccurrence = schedule.recurrence_id != null;
  // 규칙을 아직 못 받았으면 글자 없이 반복이라고만 쓴다
  const recurrenceLabel = !isOccurrence
    ? null
    : recurrence?.paused
      ? '끝난 반복'
      : recurrence
        ? formatRecurrence(recurrence)
        : '반복';
  const cat =
    schedule.category_id != null ? categories.find((c) => c.id === schedule.category_id) : null;
  const parentCat = cat?.parent_id != null ? categories.find((c) => c.id === cat.parent_id) : null;
  // 색은 자식이 있으면 자식 색, 없으면 최상위 색
  const catVars = getCategoryVars(cat?.color ?? 'gray');
  // event 타입은 자식에 명시되지 않으면 parent에서 상속
  const isEvent = (cat?.type ?? parentCat?.type) === 'event';
  const isDone = schedule.status === 'done' || schedule.status === 'cancelled';
  // 밀린 일 버튼과 같은 정의(#711): 할 일 타입만, 여러 날 일정은 끝난 날 기준
  const isOverdue = isOverdueSchedule(schedule, isEvent ? 'event' : 'task', getTodayISO());

  const handleStatusClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = NEXT_STATUS[schedule.status];
    if (next && onStatusChange) onStatusChange(schedule.id, next);
  };

  const handleCardClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClick?.(schedule);
  };

  const star = schedule.important ? <span className="text-star">★</span> : null;
  // 하루 일정의 시각. 여러 날 일정의 시각은 날짜 범위 글자에 함께 쓴다
  const timeLabel = formatScheduleTime(schedule);
  // 월간 칩은 칸이 좁아 시작 시각만 쓰고, 폰 월간에서는 숨긴다
  const chipTime =
    schedule.start_time && !isMultiDaySchedule(schedule) ? (
      <span className="shrink-0 font-semibold tabular-nums max-md:hidden">{schedule.start_time}</span>
    ) : null;

  if (isEvent) {
    return (
      <div
        onClick={handleCardClick}
        style={catVars}
        className={`cat-color flex cursor-pointer items-center overflow-hidden bg-cat font-medium whitespace-nowrap text-cat-fg ${
          compact
            ? 'h-5 gap-1 rounded-[4px] px-1.5 text-[11.5px] max-md:h-4 max-md:gap-0.5 max-md:rounded-[3px] max-md:px-[3px] max-md:text-[9.5px]'
            : `h-full gap-[5px] rounded-[6px] leading-[1.3] ${large ? 'min-h-8 px-2.5 py-1.5 text-[13px]' : 'min-h-6 px-2 py-1 text-xs'}`
        } ${isDone ? 'opacity-55' : ''}`}
      >
        {compact && isOccurrence ? (
          <RepeatIcon className="h-[11px] w-[11px] opacity-80 max-md:hidden" />
        ) : (
          <CalendarIcon className={compact ? 'h-[11px] w-[11px] max-md:hidden' : 'h-3 w-3'} />
        )}
        {star}
        {compact
          ? chipTime
          : timeLabel && (
              <span className="shrink-0 font-semibold tabular-nums opacity-85">{timeLabel}</span>
            )}
        <span className={`truncate ${isDone ? 'line-through' : ''}`}>{schedule.title}</span>
        {!compact && isOccurrence && (
          <span className="ml-auto flex shrink-0 opacity-80" title={recurrenceLabel ?? undefined}>
            <RepeatIcon className={large ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
          </span>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        onClick={handleCardClick}
        style={catVars}
        className={`cat-color flex h-5 cursor-pointer items-center gap-1 overflow-hidden rounded-[4px] bg-cat px-1.5 text-[11.5px] font-medium whitespace-nowrap text-cat-fg max-md:h-4 max-md:gap-0.5 max-md:rounded-[3px] max-md:px-[3px] max-md:text-[9.5px] ${
          isDone ? 'opacity-55' : ''
        }`}
      >
        <button
          type="button"
          onClick={handleStatusClick}
          title="상태 바꾸기"
          aria-label="상태 바꾸기"
          className="grid h-[11px] w-[11px] shrink-0 cursor-pointer place-items-center rounded-[3px] border-[1.25px] border-current opacity-60 max-md:hidden"
        >
          {schedule.status === 'done' && <CheckIcon className="h-[9px] w-[9px]" />}
          {schedule.status === 'in-progress' && (
            <span className="h-[5px] w-[5px] rounded-[1px] bg-current" />
          )}
        </button>
        {schedule.important && <span className="text-[10px] text-star">★</span>}
        {isOccurrence && <RepeatIcon className="h-[11px] w-[11px] opacity-80 max-md:hidden" />}
        {chipTime}
        <span className={`truncate ${isDone ? 'line-through' : ''}`}>{schedule.title}</span>
      </div>
    );
  }

  const memoLong =
    !!schedule.memo && (schedule.memo.split('\n').length > 3 || schedule.memo.length > 120);
  const showChild = cat && (cat.parent_id == null || spanCols == null || spanCols >= 3);
  // 주간 막대는 높이가 고정이라 제목 한 줄과 태그 줄만 그리고, 메모는 상세 화면에서 본다
  const isSpan = spanCols != null;

  return (
    <div
      onClick={handleCardClick}
      data-status={schedule.status}
      className={`group/card @container/card h-full cursor-pointer rounded-card border p-2.5 @max-[140px]/card:p-2 transition hover:shadow-subtle ${
        isSpan ? 'overflow-hidden' : ''
      } ${STATUS_BG[schedule.status] ?? 'bg-surface'} ${isOverdue ? 'border-[color-mix(in_srgb,var(--danger)_45%,var(--border))]' : 'border-border'}`}
    >
      {/* 칸이 좁으면 체크박스와 메뉴를 첫 줄에 두고 제목을 둘째 줄 전체 폭으로 내린다 */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 @max-[140px]/card:gap-y-1">
        <button
          type="button"
          onClick={handleStatusClick}
          title="상태 바꾸기"
          aria-label="상태 바꾸기"
          className={`mt-px grid h-[18px] w-[18px] shrink-0 cursor-pointer place-items-center rounded-[5px] border-[1.5px] transition ${
            CHECK_STYLES[schedule.status] ?? CHECK_STYLES.todo
          }`}
        >
          {schedule.status === 'done' && <CheckIcon className="h-[11px] w-[11px]" />}
          {schedule.status === 'in-progress' && (
            <span className="h-2 w-2 rounded-[2px] bg-text-muted" />
          )}
        </button>

        <div className="min-w-0 @max-[140px]/card:col-span-3 @max-[140px]/card:row-start-2">
          <p
            className={`text-[13.5px] font-medium leading-[1.4] ${
              isSpan ? 'truncate' : 'break-keep [overflow-wrap:anywhere]'
            } ${
              isDone ? 'text-text-subtle line-through' : 'text-text'
            }`}
          >
            {star && <span className="mr-[3px]">{star}</span>}
            {timeLabel && (
              <span
                className={`mr-[5px] font-semibold whitespace-nowrap tabular-nums ${
                  isDone ? 'text-text-subtle' : 'text-text-muted'
                }`}
              >
                {timeLabel}
              </span>
            )}
            {schedule.title}
          </p>

          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <StatusBadge status={schedule.status} />
            {parentCat && <CategoryBadge colorKey={parentCat.color} label={parentCat.name} />}
            {showChild && <CategoryBadge colorKey={cat.color} label={cat.name} />}
            {schedule.end_date && schedule.end_date !== schedule.date && (
              <span className="text-[11.5px] text-text-subtle">
                {formatDateRange(
                  schedule.date,
                  schedule.end_date,
                  schedule.start_time,
                  schedule.end_time,
                )}
              </span>
            )}
            {recurrenceLabel && (
              <span className="inline-flex items-center gap-[3px] text-[11.5px] whitespace-nowrap text-text-subtle">
                <RepeatIcon className="h-[11px] w-[11px]" />
                {recurrenceLabel}
              </span>
            )}
          </div>

          {schedule.memo && !isSpan && (
            <>
              <p
                className={`mt-1.5 text-xs leading-[1.55] whitespace-pre-wrap ${
                  schedule.status === 'done' ? 'text-text-subtle' : 'text-text-muted'
                } ${memoExpanded ? '' : 'line-clamp-3'}`}
              >
                {schedule.memo}
              </p>
              {memoLong && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMemoExpanded(!memoExpanded);
                  }}
                  className="mt-0.5 text-xs text-text-muted underline underline-offset-2"
                >
                  {memoExpanded ? '줄이기' : '더보기'}
                </button>
              )}
            </>
          )}
        </div>

        {action && (
          <div className="col-start-3 row-start-1 -mt-[3px] -mr-1 shrink-0">{action}</div>
        )}
      </div>
    </div>
  );
}

/** 기간 표시. 시각이 있으면 첫날과 끝 날 옆에 붙인다: '12/22 09:00 - 12/24 18:00' */
function formatDateRange(
  date: string | null,
  endDate: string,
  startTime?: string | null,
  endTime?: string | null,
): string {
  const fmt = (d: string, t?: string | null) => {
    const [, m, day] = d.split('-');
    return `${Number(m)}/${Number(day)}${t ? ` ${t}` : ''}`;
  };
  return date ? `${fmt(date, startTime)} - ${fmt(endDate, endTime)}` : fmt(endDate, endTime);
}

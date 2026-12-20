'use client';

import { format, getDay, parseISO } from 'date-fns';
import type { CategoryRow } from '@/lib/types';
import { WEEKDAY_LABELS, formatRecurrence } from '@/features/schedule/lib/types';
import {
  POSTPONE_MARK_THRESHOLD,
  daysOverdue,
  type OverdueItem,
} from '@/features/schedule/lib/overdue';
import { useScheduleRecurrence } from './recurrence-context';
import { CategoryBadge } from './category-badge';

/** "12/14 (일)" */
function dayLabel(date: string): string {
  const d = parseISO(date);
  return `${format(d, 'M/d')} (${WEEKDAY_LABELS[getDay(d)]})`;
}

export function Checkbox({ state }: { state: 'on' | 'off' | 'part' }) {
  return (
    <span
      aria-hidden
      className={`mt-px grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border-[1.5px] ${
        state === 'off' ? 'border-border-strong' : 'border-accent bg-accent text-accent-fg'
      }`}
    >
      {state === 'on' && (
        <svg
          width={10}
          height={10}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.5}
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {state === 'part' && <span className="h-0.5 w-2 rounded-full bg-accent-fg" />}
    </span>
  );
}

/** 밀린 일 한 줄. 눌러서 고르고, 반복 회차면 묶인 회차 수를 함께 보여 준다 */
export function OverdueItemRow({
  item,
  categories,
  today,
  selected,
  onToggle,
}: {
  item: OverdueItem;
  categories: CategoryRow[];
  today: string;
  selected: boolean;
  onToggle: () => void;
}) {
  const s = item.latest;
  const recurrence = useScheduleRecurrence(s);
  const cat = s.category_id != null ? categories.find((c) => c.id === s.category_id) : undefined;
  const parentCat =
    cat?.parent_id != null ? categories.find((c) => c.id === cat.parent_id) : undefined;
  const isRecurring = s.recurrence_id != null;
  const date = s.date ?? '';
  const isRange = !!s.end_date && s.end_date > date;

  let meta: string;
  if (isRecurring) meta = `마지막 회차 ${dayLabel(date)}`;
  else if (isRange)
    meta = `${format(parseISO(date), 'M/d')} – ${format(parseISO(s.end_date ?? date), 'M/d')}`;
  else meta = dayLabel(date);
  if (!isRecurring) meta += ` · ${daysOverdue(s, today)}일 지남`;

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      onClick={onToggle}
      className={`flex w-full items-start gap-2.5 rounded-[9px] border px-2 py-[9px] text-left transition ${
        selected ? 'border-border bg-surface-muted' : 'border-transparent hover:bg-surface-muted'
      }`}
    >
      <Checkbox state={selected ? 'on' : 'off'} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-medium text-text">
          {s.important && <span className="text-star">★</span>}
          <span className="min-w-0 break-words">{s.title}</span>
          {item.postponeCount >= POSTPONE_MARK_THRESHOLD && (
            <span className="rounded-[5px] bg-[color-mix(in_srgb,var(--danger)_12%,var(--surface))] px-1.5 py-px text-[11px] font-semibold text-danger">
              {item.postponeCount}번 미룸
            </span>
          )}
          {isRecurring && (
            <span className="rounded-[5px] border border-border bg-surface-muted px-1.5 py-px text-[11px] text-text-muted">
              {recurrence ? `${formatRecurrence(recurrence)} · ` : ''}지난 회차{' '}
              {item.older.length + 1}개
            </span>
          )}
        </span>
        <span className="mt-[3px] flex flex-wrap items-center gap-1.5 text-[11.5px] text-text-subtle">
          {parentCat && <CategoryBadge colorKey={parentCat.color} label={parentCat.name} />}
          {cat && (!parentCat || cat.name !== parentCat.name) && (
            <CategoryBadge colorKey={cat.color} label={cat.name} />
          )}
          {meta}
        </span>
      </span>
    </button>
  );
}

'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/modal';
import type {
  RecurrenceKind,
  RecurrencePattern,
  RecurrenceRow,
  RecurrenceScope,
} from '@/features/schedule/lib/types';
import {
  RECURRENCE_KINDS,
  RECURRENCE_KIND_LABELS,
  WEEKDAY_LABELS,
  formatRecurrence,
} from '@/features/schedule/lib/types';
import { RepeatIcon } from './recurrence-context';

/** 'YYYY-MM-DD'의 요일(0=일). 시각대와 관계없이 날짜 글자만으로 계산한다 */
export function weekdayOf(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 'YYYY-MM-DD'의 일 */
export function dayOf(isoDate: string): number {
  return Number(isoDate.slice(8, 10));
}

/** 종류를 바꿀 때 요일·날짜 기본값을 기준 날짜에서 채운다 */
export function patternForKind(
  kind: RecurrenceKind,
  prev: RecurrencePattern,
  baseDate: string,
): RecurrencePattern {
  if (kind === 'weekly') {
    const weekdays = prev.weekdays?.length ? prev.weekdays : [weekdayOf(baseDate)];
    return { kind, weekdays, month_day: null };
  }
  if (kind === 'monthly') {
    return { kind, weekdays: null, month_day: prev.month_day ?? dayOf(baseDate) };
  }
  return { kind, weekdays: null, month_day: null };
}

interface RecurrencePatternFieldsProps {
  pattern: RecurrencePattern;
  onChange: (next: RecurrencePattern) => void;
  /** 종류를 바꿀 때 요일·날짜 기본값을 정하는 날짜 */
  baseDate: string;
  /** 매달 날짜를 직접 고칠 수 있는지. 새 일정은 시작일의 일을 그대로 쓴다 */
  monthDayEditable?: boolean;
}

/** 반복 종류 4칸, 매주 요일 버튼, 매달 날짜, 규칙 요약 */
export function RecurrencePatternFields({
  pattern,
  onChange,
  baseDate,
  monthDayEditable = false,
}: RecurrencePatternFieldsProps) {
  const toggleWeekday = (d: number) => {
    const cur = pattern.weekdays ?? [];
    const next = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d];
    onChange({ ...pattern, weekdays: next.sort((a, b) => a - b) });
  };
  const noWeekday = pattern.kind === 'weekly' && !pattern.weekdays?.length;

  return (
    <>
      <div
        role="radiogroup"
        aria-label="반복 종류"
        className="grid grid-cols-4 gap-0.5 rounded-lg border border-border-strong bg-surface p-0.5"
      >
        {RECURRENCE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={pattern.kind === k}
            onClick={() => onChange(patternForKind(k, pattern, baseDate))}
            className={`rounded-md py-1.5 text-[13px] transition ${
              pattern.kind === k
                ? 'bg-accent font-semibold text-accent-fg'
                : 'text-text-muted hover:text-text'
            }`}
          >
            {RECURRENCE_KIND_LABELS[k]}
          </button>
        ))}
      </div>

      {pattern.kind === 'weekly' && (
        <div className="grid grid-cols-7 gap-1" aria-label="반복 요일">
          {WEEKDAY_LABELS.map((label, d) => {
            const on = pattern.weekdays?.includes(d) ?? false;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => toggleWeekday(d)}
                className={`rounded-md border py-1.5 text-[12.5px] transition ${
                  on
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border-strong bg-surface text-text-muted hover:text-text'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {pattern.kind === 'monthly' && monthDayEditable && (
        <label className="flex items-center gap-2 text-[13px] text-text-muted">
          날짜
          <input
            type="number"
            min={1}
            max={31}
            value={pattern.month_day ?? ''}
            onChange={(e) => {
              const n = Number(e.target.value);
              onChange({
                ...pattern,
                month_day: Number.isInteger(n) && n >= 1 && n <= 31 ? n : null,
              });
            }}
            className="w-16 rounded-md border border-border-strong bg-surface px-2 py-1 text-center text-sm text-text focus:border-text focus:outline-none"
          />
          일
        </label>
      )}

      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-text">
        <RepeatIcon className="h-3.5 w-3.5" />
        {noWeekday ? '요일을 하나 이상 골라줘' : formatRecurrence(pattern)}
      </div>

      {pattern.kind === 'monthly' && (pattern.month_day ?? 0) >= 29 && (
        <p className="text-xs text-text-muted">29·30·31일이 없는 달에는 그 달 말일에 만들어.</p>
      )}
    </>
  );
}

/** 규칙이 쓸 수 있는 값인지. 매주는 요일 1개 이상, 매달은 1~31일 */
export function isPatternComplete(p: RecurrencePattern): boolean {
  if (p.kind === 'weekly') return !!p.weekdays?.length;
  if (p.kind === 'monthly') return p.month_day != null;
  return true;
}

interface ScopeDialogProps {
  open: boolean;
  /** 고치는 회차 날짜 'YYYY-MM-DD' */
  date: string;
  onCancel: () => void;
  onConfirm: (scope: RecurrenceScope) => void;
}

/** 반복 회차의 내용을 고칠 때 이 일정만 바꿀지 앞으로 모든 반복을 바꿀지 고르는 창 */
export function ScopeDialog({ open, date, onCancel, onConfirm }: ScopeDialogProps) {
  const [scope, setScope] = useState<RecurrenceScope>('one');
  const md = date ? `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}` : '';
  const options: { value: RecurrenceScope; label: string; desc: string }[] = [
    {
      value: 'one',
      label: '이 일정만',
      desc: `${md} 회차 하나만 바뀌어. 다른 날 회차는 그대로야.`,
    },
    {
      value: 'all',
      label: '앞으로 모든 반복',
      desc: '오늘 이후 회차가 모두 바뀌어. 지난 회차와 따로 고친 회차는 그대로야.',
    },
  ];

  return (
    <Modal open={open} onClose={onCancel} title="바꿀 범위">
      <div role="radiogroup" aria-label="바꿀 범위" className="space-y-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={scope === o.value}
            onClick={() => setScope(o.value)}
            className={`block w-full rounded-[10px] border px-3 py-2.5 text-left transition ${
              scope === o.value
                ? 'border-accent shadow-[0_0_0_1px_var(--accent)]'
                : 'border-border-strong'
            }`}
          >
            <span className="block text-sm font-semibold text-text">{o.label}</span>
            <span className="mt-0.5 block text-xs text-text-muted">{o.desc}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-control px-4 py-2 text-sm text-text-muted hover:bg-surface-muted"
        >
          취소
        </button>
        <button
          type="button"
          onClick={() => onConfirm(scope)}
          className="rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-fg"
        >
          저장
        </button>
      </div>
    </Modal>
  );
}

interface EndRecurrenceDialogProps {
  open: boolean;
  recurrence: RecurrenceRow;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** 반복 끝내기 확인 창. 끝내면 규칙을 멈추고 오늘 이후 손대지 않은 회차를 지운다 */
export function EndRecurrenceDialog({
  open,
  recurrence,
  busy = false,
  onCancel,
  onConfirm,
}: EndRecurrenceDialogProps) {
  return (
    <Modal open={open} onClose={onCancel} title="반복 끝내기">
      <p className="text-sm text-text">
        {formatRecurrence(recurrence)} {recurrence.title} 반복을 끝낼까?
      </p>
      <p className="mt-1.5 text-xs text-text-muted">
        오늘 이후 손대지 않은 회차는 지우고, 지난 회차와 따로 고친 회차는 남겨 둘게.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-control px-4 py-2 text-sm text-text-muted hover:bg-surface-muted"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="rounded-control bg-danger px-4 py-2 text-sm font-semibold text-danger-fg disabled:opacity-50"
        >
          반복 끝내기
        </button>
      </div>
    </Modal>
  );
}

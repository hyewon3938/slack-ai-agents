'use client';

import { useEffect, useState } from 'react';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { Modal } from '@/components/ui/modal';
import { WEEKDAY_LABELS, withRo } from '@/features/schedule/lib/types';
import { WEEK_START } from '@/features/schedule/lib/calendar-utils';

interface OverdueDatePickerProps {
  open: boolean;
  /** 옮길 일정 수. 제목에 쓴다 */
  count: number;
  /** KST 오늘(YYYY-MM-DD). 이보다 앞 날짜는 고를 수 없다 */
  today: string;
  onClose: () => void;
  onPick: (date: string) => void;
}

const NAV_BTN =
  'grid h-7 w-7 place-items-center rounded-control text-text-subtle transition hover:bg-surface-muted hover:text-text disabled:opacity-30 disabled:hover:bg-transparent';

/** 밀린 일을 옮길 날짜를 고르는 작은 달력 (#711) */
export function OverdueDatePicker({ open, count, today, onClose, onPick }: OverdueDatePickerProps) {
  const [month, setMonth] = useState(() => startOfMonth(parseISO(today)));
  const [picked, setPicked] = useState<string | null>(null);

  // 열 때마다 이번 달, 고른 날짜 없음으로 시작한다
  useEffect(() => {
    if (open) {
      setMonth(startOfMonth(parseISO(today)));
      setPicked(null);
    }
  }, [open, today]);

  const gridStart = startOfWeek(month, { weekStartsOn: WEEK_START });
  const gridEnd = endOfWeek(endOfMonth(month), { weekStartsOn: WEEK_START });
  const days: Date[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const weekLabels = Array.from({ length: 7 }, (_, i) => WEEKDAY_LABELS[(i + WEEK_START) % 7]);
  const isThisMonth = isSameMonth(month, parseISO(today));

  return (
    <Modal open={open} onClose={onClose} title={`${count}개를 옮길 날짜`}>
      <div className="mx-auto w-full max-w-[300px]">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            aria-label="이전 달"
            disabled={isThisMonth}
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className={NAV_BTN}
          >
            <svg
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <span className="text-[14px] font-semibold text-text">{format(month, 'yyyy년 M월')}</span>
          <button
            type="button"
            aria-label="다음 달"
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className={NAV_BTN}
          >
            <svg
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 text-center">
          {weekLabels.map((w) => (
            <span key={w} className="py-1 text-[11px] text-text-subtle">
              {w}
            </span>
          ))}
          {days.map((d) => {
            const iso = format(d, 'yyyy-MM-dd');
            const past = iso < today;
            const isPicked = iso === picked;
            const outside = !isSameMonth(d, month);
            return (
              <button
                key={iso}
                type="button"
                disabled={past}
                onClick={() => setPicked(iso)}
                aria-pressed={isPicked}
                aria-label={format(d, 'M월 d일')}
                className={`h-9 rounded-control text-[13px] transition ${
                  isPicked
                    ? 'bg-accent font-semibold text-accent-fg'
                    : past
                      ? 'text-text-subtle opacity-50'
                      : `hover:bg-surface-muted ${outside ? 'text-text-subtle' : 'text-text'}`
                } ${iso === today && !isPicked ? 'font-bold' : ''}`}
              >
                {format(d, 'd')}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-control px-3 py-1.5 text-[13px] text-text-muted transition hover:bg-surface-muted hover:text-text"
          >
            닫기
          </button>
          <button
            type="button"
            disabled={!picked}
            onClick={() => picked && onPick(picked)}
            className="rounded-control bg-accent px-3 py-1.5 text-[13px] font-semibold text-accent-fg transition disabled:opacity-40"
          >
            {picked ? `${withRo(format(parseISO(picked), 'M/d'))} 옮기기` : '날짜를 골라 줘'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

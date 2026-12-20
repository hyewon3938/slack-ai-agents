'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import type { CategoryRow } from '@/lib/types';
import {
  countOlderOccurrences,
  type OverdueAction,
  type OverdueItem,
} from '@/features/schedule/lib/overdue';
import { Checkbox, OverdueItemRow } from './overdue-item-row';
import { OverdueActionBar } from './overdue-action-bar';
import { OverdueDatePicker } from './overdue-date-picker';

interface OverduePanelProps {
  items: OverdueItem[];
  categories: CategoryRow[];
  /** KST 오늘(YYYY-MM-DD) */
  today: string;
  /** 고른 줄에 동작을 적용한다. 성공하면 true */
  onApply: (action: OverdueAction, items: OverdueItem[]) => Promise<boolean>;
  onClose: () => void;
  /** side는 데스크톱 오른쪽 패널, sheet는 폰 바텀시트 */
  variant?: 'side' | 'sheet';
}

/** 밀린 일 목록과 묶음 동작 막대 (#711) */
export function OverduePanel({
  items,
  categories,
  today,
  onApply,
  onClose,
  variant = 'side',
}: OverduePanelProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  // 목록에서 빠진 줄은 선택에서도 뺀다
  useEffect(() => {
    setSelected((prev) => {
      const keys = new Set(items.map((i) => i.key));
      const next = new Set([...prev].filter((k) => keys.has(k)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const chosen = useMemo(() => items.filter((i) => selected.has(i.key)), [items, selected]);
  const olderCount = countOlderOccurrences(chosen);
  const allState = chosen.length === 0 ? 'off' : chosen.length === items.length ? 'on' : 'part';
  const tomorrow = format(addDays(parseISO(today), 1), 'yyyy-MM-dd');
  const disabled = chosen.length === 0 || busy;

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const run = async (action: OverdueAction) => {
    if (disabled) return;
    setBusy(true);
    const ok = await onApply(action, chosen);
    setBusy(false);
    if (ok) setSelected(new Set());
  };

  const isSheet = variant === 'sheet';

  return (
    <div
      className={`flex flex-col bg-surface ${isSheet ? 'min-h-[50vh]' : 'h-full border-l border-border'}`}
    >
      <div className="flex items-center gap-2 border-b border-border px-3.5 pt-3 pb-2.5">
        <h3 className="text-[15px] font-bold text-text">밀린 일</h3>
        <span className="text-[12.5px] text-text-subtle">{items.length}개</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          aria-label="밀린 일 닫기"
          className="grid h-7 w-7 place-items-center rounded-control text-text-subtle transition hover:bg-surface-muted hover:text-text"
        >
          <svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      {items.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-text-subtle">밀린 일을 다 정리했어</p>
      ) : (
        <>
          <button
            type="button"
            onClick={() =>
              setSelected(allState === 'on' ? new Set() : new Set(items.map((i) => i.key)))
            }
            className="flex items-center gap-2 border-b border-border px-3.5 py-2 text-[12.5px] text-text-muted"
          >
            <Checkbox state={allState} />
            전체 선택
            <span className="flex-1" />
            <span className="text-text-subtle">오래된 순</span>
          </button>

          <div
            className={`flex flex-1 flex-col gap-1 px-2 py-1.5 ${isSheet ? '' : 'min-h-0 overflow-y-auto'}`}
          >
            {items.map((item) => (
              <OverdueItemRow
                key={item.key}
                item={item}
                categories={categories}
                today={today}
                selected={selected.has(item.key)}
                onToggle={() => toggle(item.key)}
              />
            ))}
          </div>

          <OverdueActionBar
            count={chosen.length}
            olderCount={olderCount}
            disabled={disabled}
            sticky={isSheet}
            onClear={() => setSelected(new Set())}
            onToday={() => void run({ kind: 'date', date: today })}
            onTomorrow={() => void run({ kind: 'date', date: tomorrow })}
            onPickDate={() => setPicking(true)}
            onBacklog={() => void run({ kind: 'backlog' })}
            onCancel={() => void run({ kind: 'cancel' })}
          />
        </>
      )}

      <OverdueDatePicker
        open={picking}
        count={chosen.length}
        today={today}
        onClose={() => setPicking(false)}
        onPick={(date) => {
          setPicking(false);
          void run({ kind: 'date', date });
        }}
      />
    </div>
  );
}

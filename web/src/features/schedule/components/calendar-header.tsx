'use client';

import type { ReactNode } from 'react';

export type CalendarView = 'month' | 'week' | 'day';

interface CalendarHeaderProps {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  /** 제목 — 일 보기에서는 일진 상자가 함께 들어간다 */
  title: ReactNode;
  /** 폰 상단 제목 — 일진 상자 없이 짧게 */
  mobileTitle: string;
  /** 제목 옆 보조 문구 — 주 보기의 날짜 범위, 일 보기의 완료 수 */
  range?: ReactNode;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onAdd: () => void;
  /** 필터 버튼과 팝오버. iconOnly 여부를 받아 데스크톱·폰에 각각 그린다 */
  renderFilter?: (iconOnly: boolean) => ReactNode;
}

const VIEWS: { key: CalendarView; label: string }[] = [
  { key: 'month', label: '월' },
  { key: 'week', label: '주' },
  { key: 'day', label: '일' },
];

const ICON_BTN =
  'inline-flex h-7 w-7 items-center justify-center rounded-control text-text-subtle transition hover:bg-surface-muted hover:text-text';

function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const PREV = 'M15 6l-6 6 6 6';
const NEXT = 'M9 6l6 6-6 6';
const PLUS = 'M12 5v14M5 12h14';

function ViewPill({
  view,
  onViewChange,
}: {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
}) {
  return (
    <div className="flex gap-0.5 rounded-[9px] bg-surface-muted p-[3px]">
      {VIEWS.map((v) => (
        <button
          key={v.key}
          type="button"
          onClick={() => onViewChange(v.key)}
          className={`h-[26px] rounded-[7px] px-3 text-[12.5px] transition ${
            view === v.key
              ? 'bg-segment-active font-semibold text-text shadow-segment'
              : 'font-medium text-text-muted hover:text-text'
          }`}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

export function CalendarHeader({
  view,
  onViewChange,
  title,
  mobileTitle,
  range,
  onPrev,
  onNext,
  onToday,
  onAdd,
  renderFilter,
}: CalendarHeaderProps) {
  return (
    <>
      {/* 데스크톱 */}
      <div className="hidden h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-5 md:flex">
        <div className="flex min-w-0 items-center gap-2.5">
          <h3 className="flex items-center gap-2 text-[17px] font-bold tracking-[-0.01em] whitespace-nowrap text-text">
            {title}
          </h3>
          {range && <span className="text-[13px] whitespace-nowrap text-text-subtle">{range}</span>}
          <div className="ml-1 flex items-center gap-0.5">
            <button type="button" onClick={onPrev} className={ICON_BTN} aria-label="이전">
              <Icon d={PREV} />
            </button>
            <button
              type="button"
              onClick={onToday}
              className="h-7 rounded-control border border-border-strong bg-surface px-2.5 text-[12.5px] font-medium text-text transition hover:bg-surface-muted"
            >
              오늘
            </button>
            <button type="button" onClick={onNext} className={ICON_BTN} aria-label="다음">
              <Icon d={NEXT} />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          {renderFilter?.(false)}
          <ViewPill view={view} onViewChange={onViewChange} />
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex h-8 items-center gap-1.5 rounded-control bg-accent px-3 text-[13px] font-medium text-accent-fg transition hover:opacity-90"
          >
            <Icon d={PLUS} />새 일정
          </button>
        </div>
      </div>

      {/* 폰 */}
      <div className="shrink-0 border-b border-border bg-surface px-4 pt-1 pb-2.5 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              className={`${ICON_BTN} -ml-1.5`}
              aria-label="이전"
            >
              <Icon d={PREV} />
            </button>
            <button
              type="button"
              onClick={onToday}
              className="truncate text-[18px] font-bold tracking-[-0.01em] text-text"
              aria-label="오늘로 이동"
            >
              {mobileTitle}
            </button>
            <button type="button" onClick={onNext} className={ICON_BTN} aria-label="다음">
              <Icon d={NEXT} />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {renderFilter?.(true)}
            <ViewPill view={view} onViewChange={onViewChange} />
          </div>
        </div>
      </div>

      {/* FAB (폰) — 하단 탭 위 */}
      <button
        type="button"
        onClick={onAdd}
        aria-label="새 일정"
        className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-fg shadow-elevated transition active:scale-95 md:hidden"
      >
        <Icon d={PLUS} size={22} />
      </button>
    </>
  );
}

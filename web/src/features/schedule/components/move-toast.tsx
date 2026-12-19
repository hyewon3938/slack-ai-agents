'use client';

import type { MoveToastState } from '@/features/schedule/hooks/use-schedule-moves';

interface MoveToastProps {
  toast: MoveToastState | null;
  onUndo: () => void;
  onDismiss: () => void;
}

const TOAST_BTN_HOVER = 'hover:bg-[color-mix(in_srgb,var(--accent-fg)_12%,transparent)]';

/** 일정을 옮기거나 되돌린 직후 화면 아래에 잠깐 뜨는 알림 */
export function MoveToast({ toast, onUndo, onDismiss }: MoveToastProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-[72px] bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 z-[70] flex md:inset-x-0 md:bottom-6 md:justify-center md:px-4"
    >
      <div className="flex max-w-full min-w-0 items-center gap-3 rounded-popover bg-accent py-2 pr-2 pl-4 text-[13px] text-accent-fg shadow-elevated md:max-w-md md:text-[13.5px]">
        <span className="min-w-0 truncate">
          {toast.title}
          <span className="opacity-65"> → {toast.label}</span>
        </span>
        {toast.kind === 'moved' ? (
          <button
            type="button"
            onClick={onUndo}
            className={`shrink-0 rounded-control px-2.5 py-1 font-semibold transition ${TOAST_BTN_HOVER}`}
          >
            되돌리기
            <kbd className="ml-1.5 hidden font-mono text-[11.5px] font-normal opacity-60 md:inline">
              Ctrl+Z
            </kbd>
          </button>
        ) : (
          <span className="shrink-0 px-2.5 py-1 opacity-65">되돌렸어</span>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="알림 닫기"
          className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-control opacity-70 transition ${TOAST_BTN_HOVER}`}
        >
          <svg
            width={15}
            height={15}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}

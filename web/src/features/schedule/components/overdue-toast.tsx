'use client';

import type { OverdueToastState } from '@/features/schedule/hooks/use-overdue';

interface OverdueToastProps {
  toast: OverdueToastState | null;
  onUndo: () => void;
  onDismiss: () => void;
  /** 폰에서 밀린 일 바텀시트가 열려 있으면 동작 막대를 가리지 않게 화면 위쪽에 띄운다 */
  sheetOpen?: boolean;
}

const TOAST_BTN_HOVER = 'hover:bg-[color-mix(in_srgb,var(--accent-fg)_12%,transparent)]';

/** 밀린 일 묶음 동작 뒤에 뜨는 알림. 위치와 모양은 MoveToast와 같다 (#711) */
export function OverdueToast({ toast, onUndo, onDismiss, sheetOpen = false }: OverdueToastProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed z-[70] flex md:inset-x-0 md:top-auto md:bottom-6 md:justify-center md:px-4 ${
        sheetOpen
          ? 'inset-x-3 top-[calc(12px+env(safe-area-inset-top))] justify-center'
          : 'right-[72px] bottom-[calc(84px+env(safe-area-inset-bottom))] left-3'
      }`}
    >
      <div className="flex max-w-full min-w-0 items-center gap-3 rounded-popover bg-accent py-2 pr-2 pl-4 text-[13px] text-accent-fg shadow-elevated md:max-w-md md:text-[13.5px]">
        <span className="min-w-0 truncate">
          {toast.count && <b className="font-semibold">{toast.count}</b>}
          {toast.message}
        </span>
        {toast.undo && (
          <button
            type="button"
            onClick={onUndo}
            className={`shrink-0 rounded-control px-2.5 py-1 font-semibold transition ${TOAST_BTN_HOVER}`}
          >
            되돌리기
          </button>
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

'use client';

import { useEffect, useRef, useCallback } from 'react';
import { StatusBarDim } from '@/components/ui/status-bar-dim';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** 닫기 전 확인. false 반환 시 닫기 취소 */
  onBeforeClose?: () => boolean;
}

export function Modal({ open, onClose, title, children, onBeforeClose }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const guardedClose = useCallback(() => {
    if (onBeforeClose && !onBeforeClose()) return;
    onClose();
  }, [onClose, onBeforeClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      dialog.showModal();
    } else {
      dialog.close();
    }
  }, [open]);

  // ESC 키로 닫을 때 가드 적용
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      guardedClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [open, guardedClose]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target === dialogRef.current) {
        guardedClose();
      }
    },
    [guardedClose],
  );

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg overflow-hidden rounded-modal border-0 bg-surface p-0 text-text shadow-elevated backdrop:bg-[var(--overlay,rgba(0,0,0,0.36))]"
    >
      <StatusBarDim />
      <div onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border py-3.5 pr-3 pl-[18px]">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button
            onClick={guardedClose}
            aria-label="닫기"
            className="flex h-8 w-8 items-center justify-center rounded-control text-text-subtle transition hover:bg-surface-muted hover:text-text"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto px-[18px] py-4" style={{ maxHeight: 'calc(90vh - 61px)' }}>
          {children}
        </div>
      </div>
    </dialog>
  );
}

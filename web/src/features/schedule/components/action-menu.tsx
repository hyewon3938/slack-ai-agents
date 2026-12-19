'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { ScheduleRow } from '@/features/schedule/lib/types';

/** 카드 메뉴가 부르는 일정 변경 함수 묶음 */
export interface ScheduleActionHandlers {
  onStatusChange: (id: number, status: string) => void;
  onToggleImportant: (id: number) => void;
  onPostpone: (id: number) => void;
  onMoveToBacklog: (id: number) => void;
  onDelete: (id: number) => void;
}

interface ActionMenuProps {
  schedule: Pick<ScheduleRow, 'id' | 'important' | 'status'>;
  actions: ScheduleActionHandlers;
}

const MENU_WIDTH = 160;
const ITEM_BASE = 'flex w-full items-center rounded-control px-2.5 py-2 text-left text-[13px]';
const ITEM = `${ITEM_BASE} text-text hover:bg-surface-muted`;

export function ActionMenu({ schedule, actions }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setMenuPos({ top: rect.bottom + 4, left: rect.right - MENU_WIDTH });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleScroll = () => setOpen(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, updatePosition]);

  const run = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    fn();
  };
  const { id } = schedule;
  const cancelled = schedule.status === 'cancelled';

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="일정 메뉴"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        className="grid h-6 w-6 place-items-center rounded-[6px] text-text-subtle transition hover:bg-surface-muted hover:text-text-muted"
      >
        <svg className="h-[15px] w-[15px] fill-current" viewBox="0 0 20 20" aria-hidden>
          <path d="M10 6a2 2 0 110-4 2 2 0 010 4zm0 6a2 2 0 110-4 2 2 0 010 4zm0 6a2 2 0 110-4 2 2 0 010 4z" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-[9999] rounded-popover border border-border bg-surface p-1 shadow-elevated"
            style={{ top: menuPos.top, left: menuPos.left, width: MENU_WIDTH }}
          >
            <button
              type="button"
              className={ITEM}
              onClick={run(() => actions.onToggleImportant(id))}
            >
              {schedule.important ? '중요 해제' : '중요 설정'}
            </button>
            <button type="button" className={ITEM} onClick={run(() => actions.onPostpone(id))}>
              내일로 미루기
            </button>
            <button type="button" className={ITEM} onClick={run(() => actions.onMoveToBacklog(id))}>
              백로그로 이동
            </button>
            <button
              type="button"
              className={ITEM}
              onClick={run(() => actions.onStatusChange(id, cancelled ? 'todo' : 'cancelled'))}
            >
              {cancelled ? '취소 해제' : '취소하기'}
            </button>
            <hr className="mx-1.5 my-1 border-border" />
            <button
              type="button"
              // 삭제 확인은 사유 모달(DeleteReasonModal) 단일 지점 — 여기에 confirm 추가 금지 (#590)
              onClick={run(() => actions.onDelete(id))}
              className={`${ITEM_BASE} text-danger hover:bg-[color-mix(in_srgb,var(--danger)_8%,var(--surface))]`}
            >
              삭제
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

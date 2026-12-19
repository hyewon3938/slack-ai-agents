'use client';

import { useDndContext, useDraggable } from '@dnd-kit/core';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { ScheduleCard } from './schedule-card';

interface DraggableCardProps {
  schedule: ScheduleRow;
  categories: CategoryRow[];
  onStatusChange?: (id: number, status: string) => void;
  onClick?: (schedule: ScheduleRow) => void;
  compact?: boolean;
  large?: boolean;
  action?: React.ReactNode;
}

/** 이 일정을 옮기거나 늘이는 중인지 — 원래 자리를 흐리게 그릴 때 쓴다 */
export function useIsDraggingSchedule(scheduleId: number, suffix = ''): boolean {
  const { active } = useDndContext();
  if (!active) return false;
  const id = String(active.id);
  return [`move-`, `resize-`, `resize-r-`].some((p) => id === `${p}${scheduleId}${suffix}`);
}

/** 좌우 끝을 끌어 기간을 바꾸는 손잡이. 부모에 `group` 클래스가 있어야 hover 때 보인다 */
export function ResizeHandle({
  id,
  side,
  narrow,
}: {
  id: string;
  side: 'left' | 'right';
  narrow?: boolean;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      aria-label={side === 'left' ? '시작일 바꾸기' : '종료일 바꾸기'}
      onClick={(e) => e.stopPropagation()}
      className={`absolute top-0 z-10 grid h-full cursor-ew-resize place-items-center opacity-0 transition-opacity group-hover:opacity-100 ${
        side === 'left' ? 'left-0' : 'right-0'
      } ${narrow ? 'w-2' : 'w-2.5'}`}
    >
      <span className={`w-[3px] rounded-[2px] bg-border-strong ${narrow ? 'h-3' : 'h-[18px]'}`} />
    </div>
  );
}

export function DraggableCard({
  schedule,
  categories,
  onStatusChange,
  onClick,
  compact,
  large,
  action,
}: DraggableCardProps) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: `move-${schedule.id}` });
  const faded = useIsDraggingSchedule(schedule.id);
  return (
    <div className={`group relative ${faded ? 'opacity-30' : ''}`}>
      <ResizeHandle id={`resize-${schedule.id}`} side="left" narrow={compact} />
      <div ref={setNodeRef} {...listeners} {...attributes}>
        <ScheduleCard
          schedule={schedule}
          categories={categories}
          onStatusChange={onStatusChange}
          onClick={onClick}
          compact={compact}
          large={large}
          action={compact ? undefined : action}
        />
      </div>
      <ResizeHandle id={`resize-r-${schedule.id}`} side="right" narrow={compact} />
    </div>
  );
}

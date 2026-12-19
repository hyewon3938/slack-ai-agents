'use client';

import { useDraggable } from '@dnd-kit/core';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import type { WeekSpan } from '@/features/schedule/lib/calendar-utils';
import { ActionMenu, type ScheduleActionHandlers } from './action-menu';
import { ResizeHandle, useIsDraggingSchedule } from './draggable-card';
import { ScheduleCard } from './schedule-card';

/** 주간 화면의 막대. 이벤트는 이벤트 줄에, 여러 날 할 일은 그 아래 lane에 놓인다 */
export function WeekSpanBar({
  span,
  categories,
  top,
  height,
  actions,
  onClick,
}: {
  span: WeekSpan;
  categories: CategoryRow[];
  top: number;
  height: number;
  actions: ScheduleActionHandlers;
  onClick: (schedule: ScheduleRow) => void;
}) {
  const { schedule } = span;
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `move-${schedule.id}-wk` });
  const faded = useIsDraggingSchedule(schedule.id, '-wk');
  const cols = span.endCol - span.startCol + 1;

  return (
    <div
      className={`group absolute z-[2] ${faded ? 'opacity-30' : ''}`}
      style={{
        left: `calc(${(span.startCol / 7) * 100}% + 6px)`,
        width: `calc(${(cols / 7) * 100}% - 12px)`,
        top,
        height,
      }}
    >
      {!span.startsBeforeWeek && <ResizeHandle id={`resize-${schedule.id}-wk`} side="left" />}
      <div ref={setNodeRef} {...listeners} {...attributes} className="h-full">
        <ScheduleCard
          schedule={schedule}
          categories={categories}
          onStatusChange={actions.onStatusChange}
          onClick={onClick}
          spanCols={cols}
          action={<ActionMenu schedule={schedule} actions={actions} />}
        />
      </div>
      {!span.endsAfterWeek && <ResizeHandle id={`resize-r-${schedule.id}-wk`} side="right" />}
    </div>
  );
}

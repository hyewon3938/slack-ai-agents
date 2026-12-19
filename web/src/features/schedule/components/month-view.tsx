'use client';

import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  isToday,
} from 'date-fns';
import { useDraggable } from '@dnd-kit/core';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import { compareSchedulePriority, getScheduleType } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import {
  computeWeekLayout,
  WEEK_START,
  type WeekSpan,
} from '@/features/schedule/lib/calendar-utils';
import { DroppableDay } from './droppable-day';
import { DraggableCard, ResizeHandle, useIsDraggingSchedule } from './draggable-card';
import { ScheduleCard } from './schedule-card';
import { SajuPillarLabel } from './saju-pillar-label';

interface MonthViewProps {
  currentDate: Date;
  schedules: ScheduleRow[];
  categories: CategoryRow[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  onScheduleClick: (schedule: ScheduleRow) => void;
  onStatusChange: (id: number, status: string) => void;
}

const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];
const MAX_VISIBLE = 3;
const CHIP_H = 20;
const CHIP_GAP = 3;
// 칸 위 padding 6 + 날짜 머리 26 + 머리 아래 여백 4. 막대 top 계산의 기준
const BAR_TOP = 36;

function dayNumClass(today: boolean, dayOfWeek: number) {
  if (today) return 'bg-accent text-accent-fg';
  if (dayOfWeek === 0) return 'text-danger';
  if (dayOfWeek === 6) return 'text-saturday';
  return 'text-text';
}

export function MonthView({
  currentDate,
  schedules,
  categories,
  selectedDate,
  onSelectDate,
  onScheduleClick,
  onStatusChange,
}: MonthViewProps) {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const calStart = startOfWeek(monthStart, { weekStartsOn: WEEK_START });
  const calEnd = endOfWeek(monthEnd, { weekStartsOn: WEEK_START });
  const days = eachDayOfInterval({ start: calStart, end: calEnd });

  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  // 이벤트는 하루짜리도 막대로 그린다
  const isEvent = (s: ScheduleRow) => getScheduleType(s, categories) === 'event';

  return (
    <div className="flex flex-col bg-surface md:flex-1">
      <div className="grid grid-cols-7 border-b border-border">
        {DAY_NAMES.map((name, i) => (
          <div
            key={name}
            className={`py-1.5 text-center text-[10.5px] md:py-2 md:text-[11.5px] ${
              i === 6 ? 'text-danger opacity-75' : i === 5 ? 'text-saturday' : 'text-text-subtle'
            }`}
          >
            {name}
          </div>
        ))}
      </div>

      {weeks.map((weekDays, weekIdx) => {
        const layout = computeWeekLayout(weekDays, schedules, categories, { asSpan: isEvent });
        const bandH = layout.laneCount * (CHIP_H + CHIP_GAP);

        return (
          <div
            key={weekIdx}
            className="relative grid grid-cols-7 border-b border-border last:border-b-0 md:flex-1"
          >
            {weekDays.map((day) => {
              const dateStr = format(day, 'yyyy-MM-dd');
              const singles = layout.singleDay.get(dateStr) ?? [];
              const isCurrentMonth = isSameMonth(day, currentDate);
              const today = isToday(day);
              const dayOfWeek = day.getDay();
              const mobileList = getDaySchedules(dateStr, schedules, categories);

              return (
                <DroppableDay
                  key={dateStr}
                  dateStr={dateStr}
                  onClick={() => onSelectDate(dateStr)}
                  className={`min-h-[92px] min-w-0 cursor-pointer border-r border-border px-0.5 py-1 transition-colors last:border-r-0 md:min-h-[110px] md:px-1.5 md:pt-1.5 md:pb-1 ${
                    isCurrentMonth ? '' : 'bg-surface-muted'
                  } ${selectedDate === dateStr ? 'shadow-[inset_0_0_0_1.5px_var(--text)]' : ''}`}
                >
                  {/* 폰: 날짜 숫자와 그 날 일정 칩 3개까지 */}
                  <div className="md:hidden">
                    <div
                      className={`mx-auto mb-0.5 grid h-[22px] w-[22px] place-items-center rounded-full text-[11.5px] font-semibold ${dayNumClass(today, dayOfWeek)} ${
                        isCurrentMonth ? '' : 'opacity-40'
                      }`}
                    >
                      {format(day, 'd')}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {mobileList.slice(0, MAX_VISIBLE).map((s) => (
                        <ScheduleCard key={s.id} schedule={s} categories={categories} compact />
                      ))}
                      {mobileList.length > MAX_VISIBLE && (
                        <div className="px-0.5 text-[9.5px] text-text-subtle">
                          +{mobileList.length - MAX_VISIBLE}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 데스크탑: 날짜·일진, 막대 자리, 하루 할 일 칩 */}
                  <div className="hidden md:block">
                    <div className="mb-1 flex h-[26px] items-center gap-1.5">
                      <span
                        className={`grid h-6 w-6 flex-none place-items-center rounded-full text-[12.5px] font-semibold ${dayNumClass(today, dayOfWeek)} ${
                          isCurrentMonth ? '' : 'opacity-40'
                        }`}
                      >
                        {format(day, 'd')}
                      </span>
                      <SajuPillarLabel
                        dateStr={dateStr}
                        today={today}
                        dimmed={!isCurrentMonth}
                        compact
                        align="start"
                        className="min-w-0"
                      />
                    </div>
                    {bandH > 0 && <div style={{ height: bandH }} />}
                    <div className="flex flex-col gap-[3px]">
                      {singles.slice(0, MAX_VISIBLE).map((s) => (
                        <DraggableCard
                          key={s.id}
                          schedule={s}
                          categories={categories}
                          onStatusChange={onStatusChange}
                          onClick={onScheduleClick}
                          compact
                        />
                      ))}
                      {singles.length > MAX_VISIBLE && (
                        <div className="px-1 text-[11px] text-text-subtle">
                          +{singles.length - MAX_VISIBLE}
                        </div>
                      )}
                    </div>
                  </div>
                </DroppableDay>
              );
            })}

            {layout.spans.map((span) => (
              <MonthSpanBar
                key={`span-${span.schedule.id}-${weekIdx}`}
                span={span}
                categories={categories}
                weekIdx={weekIdx}
                onStatusChange={onStatusChange}
                onClick={onScheduleClick}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function MonthSpanBar({
  span,
  categories,
  weekIdx,
  onStatusChange,
  onClick,
}: {
  span: WeekSpan;
  categories: CategoryRow[];
  weekIdx: number;
  onStatusChange: (id: number, status: string) => void;
  onClick: (schedule: ScheduleRow) => void;
}) {
  const suffix = `-m${weekIdx}`;
  const { schedule } = span;
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `move-${schedule.id}${suffix}`,
  });
  const faded = useIsDraggingSchedule(schedule.id, suffix);
  const cols = span.endCol - span.startCol + 1;

  return (
    <div
      className={`group absolute z-[2] hidden md:block ${faded ? 'opacity-30' : ''}`}
      style={{
        left: `calc(${(span.startCol / 7) * 100}% + 4px)`,
        width: `calc(${(cols / 7) * 100}% - 8px)`,
        top: BAR_TOP + span.lane * (CHIP_H + CHIP_GAP),
        height: CHIP_H,
      }}
    >
      {!span.startsBeforeWeek && (
        <ResizeHandle id={`resize-${schedule.id}${suffix}`} side="left" narrow />
      )}
      <div ref={setNodeRef} {...listeners} {...attributes} className="h-full">
        <ScheduleCard
          schedule={schedule}
          categories={categories}
          onStatusChange={onStatusChange}
          onClick={onClick}
          compact
        />
      </div>
      {!span.endsAfterWeek && (
        <ResizeHandle id={`resize-r-${schedule.id}${suffix}`} side="right" narrow />
      )}
    </div>
  );
}

/** 폰 월간용: 그 날에 걸친 모든 일정 (기간 일정 포함, 우선순위 정렬) */
function getDaySchedules(
  dateStr: string,
  schedules: ScheduleRow[],
  categories: CategoryRow[],
): ScheduleRow[] {
  return schedules
    .filter((s) => s.date != null && s.date <= dateStr && (s.end_date ?? s.date) >= dateStr)
    .sort((a, b) => compareSchedulePriority(a, b, categories));
}

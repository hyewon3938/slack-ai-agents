'use client';

import { useRef, useEffect } from 'react';
import { startOfWeek, addDays, format, isToday } from 'date-fns';
import { ko } from 'date-fns/locale';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import { compareSchedulePriority, getScheduleType } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { computeWeekLayout, WEEK_START } from '@/features/schedule/lib/calendar-utils';
import { DroppableDay } from './droppable-day';
import { DraggableCard } from './draggable-card';
import { ActionMenu, type ScheduleActionHandlers } from './action-menu';
import { SajuPillarLabel } from './saju-pillar-label';
import { WeekSpanBar } from './week-span-bar';

interface WeekViewProps {
  currentDate: Date;
  schedules: ScheduleRow[];
  categories: CategoryRow[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  onScheduleClick: (schedule: ScheduleRow) => void;
  actions: ScheduleActionHandlers;
}

const TASK_LANE = 76;
const LANE_GAP = 6;
const EV_H = 26;
const EV_GAP = 4;
// 칸 위 padding 10 + 날짜 머리 84 + 머리 아래 여백 10. 막대 top 계산의 기준
const BAND_TOP = 104;

export function WeekView({
  currentDate,
  schedules,
  categories,
  selectedDate,
  onSelectDate,
  onScheduleClick,
  actions,
}: WeekViewProps) {
  const todayRef = useRef<HTMLDivElement>(null);
  const weekStart = startOfWeek(currentDate, { weekStartsOn: WEEK_START });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // 이벤트는 하루짜리도 날짜 아래 이벤트 줄에 막대로, 할 일은 여러 날만 막대로 둔다
  const isEvent = (s: ScheduleRow) => getScheduleType(s, categories) === 'event';
  const evLayout = computeWeekLayout(days, schedules.filter(isEvent), categories, {
    asSpan: () => true,
  });
  const taskLayout = computeWeekLayout(
    days,
    schedules.filter((s) => !isEvent(s)),
    categories,
  );
  const evLanes = evLayout.laneCount;
  const bandH = evLanes ? evLanes * (EV_H + EV_GAP) - EV_GAP + 8 : 0;
  const taskTop = BAND_TOP + (bandH ? bandH + 8 : 0);

  // 모바일: 오늘 날짜로 자동 스크롤 (뷰 진입, 오늘 버튼, 주 이동 시)
  useEffect(() => {
    const timer = setTimeout(() => {
      todayRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 300);
    return () => clearTimeout(timer);
  }, [currentDate]);

  const menu = (s: ScheduleRow) => <ActionMenu schedule={s} actions={actions} />;

  return (
    <div className="flex flex-col md:flex-1">
      {/* 데스크탑: 가로 7열 + 막대 */}
      <div className="relative hidden bg-surface md:grid md:flex-1 md:grid-cols-7">
        {days.map((day, colIndex) => {
          const dateStr = format(day, 'yyyy-MM-dd');
          const singles = taskLayout.singleDay.get(dateStr) ?? [];
          const today = isToday(day);
          const dayOfWeek = day.getDay();
          const lanes = taskLayout.laneCountPerDay[colIndex] ?? 0;

          return (
            <DroppableDay
              key={dateStr}
              dateStr={dateStr}
              onClick={() => onSelectDate(dateStr)}
              className={`min-h-[300px] min-w-0 cursor-pointer border-r border-border px-2 py-2.5 last:border-r-0 ${
                selectedDate === dateStr ? 'bg-selected' : ''
              }`}
            >
              <div className="mb-2.5 h-[84px] text-center">
                <div
                  className={`text-[11.5px] ${
                    dayOfWeek === 0
                      ? 'text-danger opacity-75'
                      : dayOfWeek === 6
                        ? 'text-saturday'
                        : 'text-text-subtle'
                  }`}
                >
                  {format(day, 'EEE', { locale: ko })}
                </div>
                <div
                  className={`mx-auto mt-1 mb-0.5 grid h-[30px] w-[30px] place-items-center rounded-full text-sm font-semibold ${
                    today ? 'bg-accent text-accent-fg' : 'text-text'
                  }`}
                >
                  {format(day, 'd')}
                </div>
                <SajuPillarLabel dateStr={dateStr} today={today} />
              </div>

              {bandH > 0 && (
                <div className="-mx-2 mb-2 border-b border-border" style={{ height: bandH }} />
              )}
              {lanes > 0 && (
                <div
                  className="mb-1.5"
                  style={{ height: lanes * (TASK_LANE + LANE_GAP) - LANE_GAP }}
                />
              )}

              <div className="flex flex-col gap-1.5">
                {singles.map((s) => (
                  <DraggableCard
                    key={s.id}
                    schedule={s}
                    categories={categories}
                    onStatusChange={actions.onStatusChange}
                    onClick={onScheduleClick}
                    action={menu(s)}
                  />
                ))}
              </div>
            </DroppableDay>
          );
        })}

        {evLayout.spans.map((span) => (
          <WeekSpanBar
            key={`ev-${span.schedule.id}`}
            span={span}
            categories={categories}
            top={BAND_TOP + span.lane * (EV_H + EV_GAP)}
            height={EV_H}
            actions={actions}
            onClick={onScheduleClick}
          />
        ))}
        {taskLayout.spans.map((span) => (
          <WeekSpanBar
            key={`span-${span.schedule.id}`}
            span={span}
            categories={categories}
            top={taskTop + span.lane * (TASK_LANE + LANE_GAP)}
            height={TASK_LANE}
            actions={actions}
            onClick={onScheduleClick}
          />
        ))}
      </div>

      {/* 모바일: 세로 리스트 (DroppableDay 미사용 — 데스크탑과 ID 충돌 방지) */}
      <div className="pb-24 md:hidden md:pb-0">
        {days.map((day) => {
          const dateStr = format(day, 'yyyy-MM-dd');
          const daySchedules = getMobileSchedules(day, schedules, categories);
          const today = isToday(day);

          return (
            <div
              key={dateStr}
              ref={today ? todayRef : undefined}
              onClick={() => onSelectDate(dateStr)}
              className={`border-b border-border px-4 py-3 last:border-b-0 ${
                selectedDate === dateStr ? 'bg-selected' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="flex w-14 shrink-0 flex-col items-center">
                  <div
                    className={`flex h-12 w-12 flex-col items-center justify-center rounded-full ${
                      today ? 'bg-accent text-accent-fg' : 'bg-surface-muted text-text'
                    }`}
                  >
                    <span className="text-[10px] leading-none font-medium">
                      {format(day, 'EEE', { locale: ko })}
                    </span>
                    <span className="text-base leading-tight font-bold">{format(day, 'd')}</span>
                  </div>
                  <SajuPillarLabel dateStr={dateStr} today={today} className="mt-1.5" />
                  {daySchedules.length > 0 && (
                    <span className="mt-0.5 text-[10px] text-text-subtle">
                      {daySchedules.length}건
                    </span>
                  )}
                </div>

                {daySchedules.length > 0 && (
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    {daySchedules.map((s) => (
                      <DraggableCard
                        key={s.id}
                        schedule={s}
                        categories={categories}
                        onStatusChange={actions.onStatusChange}
                        onClick={onScheduleClick}
                        action={menu(s)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 모바일용: 해당 날짜의 모든 일정 (다일 포함, 우선순위 정렬) */
function getMobileSchedules(
  date: Date,
  schedules: ScheduleRow[],
  categories: CategoryRow[],
): ScheduleRow[] {
  const dateStr = format(date, 'yyyy-MM-dd');
  return schedules
    .filter((s) => {
      if (s.date === dateStr) return true;
      if (s.date && s.end_date && s.date <= dateStr && s.end_date >= dateStr) return true;
      return false;
    })
    .sort((a, b) => compareSchedulePriority(a, b, categories));
}

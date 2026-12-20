'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { ko } from 'date-fns/locale';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import {
  compareByStatus,
  compareByStartTime,
  isMultiDaySchedule,
  lookupCategory,
  getScheduleType,
  getScheduleTopCategoryName,
} from '@/features/schedule/lib/types';
import { WEEK_START } from '@/features/schedule/lib/calendar-utils';
import type { CategoryRow } from '@/lib/types';
import { getDayPillar } from '@/lib/saju';
import { ScheduleCard } from './schedule-card';
import { ActionMenu } from './action-menu';
import type { ScheduleActionHandlers } from './action-menu';
import { CategoryBadge } from './category-badge';

interface DayViewProps {
  currentDate: Date;
  schedules: ScheduleRow[];
  categories: CategoryRow[];
  onScheduleClick: (schedule: ScheduleRow) => void;
  actions: ScheduleActionHandlers;
  /** 미니 달력에서 날짜를 고르면 그 날로 이동 */
  onSelectDay: (date: Date) => void;
  /** 옆 백로그 목록 */
  backlog: ScheduleRow[];
  onAssignBacklog: (id: number, dateStr: string) => void;
}

interface Section {
  title: string;
  items: ScheduleRow[];
}

/** 날짜에 걸친 일정인지 — 하루 일정이거나 기간 안에 든 날 */
export function coversDate(s: ScheduleRow, dateStr: string): boolean {
  if (!s.date) return false;
  return s.date <= dateStr && (s.end_date ?? s.date) >= dateStr;
}

/** 할 일 완료 수 — 이벤트는 세지 않는다 */
export function countDayTasks(
  schedules: ScheduleRow[],
  categories: CategoryRow[],
  dateStr: string,
): { done: number; total: number } {
  const tasks = schedules.filter(
    (s) =>
      coversDate(s, dateStr) &&
      getScheduleType(s, categories) !== 'event' &&
      s.status !== 'cancelled',
  );
  return { done: tasks.filter((s) => s.status === 'done').length, total: tasks.length };
}

/** 일진 상자 — 한자는 굵게, 한글은 작게 */
export function PillarBox({ dateStr, small = false }: { dateStr: string; small?: boolean }) {
  const pillar = getDayPillar(dateStr);
  return (
    <span className="inline-flex items-baseline gap-1 rounded-[6px] border border-border-strong px-2 py-0.5 text-text">
      <b className={`font-semibold ${small ? 'text-[13px]' : 'text-[15px]'}`}>{pillar.hanja}</b>
      <span className="text-[11.5px] font-normal text-text-muted">{pillar.hangul}</span>
    </span>
  );
}

export function DayView({
  currentDate,
  schedules,
  categories,
  onScheduleClick,
  actions,
  onSelectDay,
  backlog,
  onAssignBacklog,
}: DayViewProps) {
  const dateStr = format(currentDate, 'yyyy-MM-dd');
  const daySchedules = schedules.filter((s) => coversDate(s, dateStr));
  const sections = buildDaySections(daySchedules, categories);
  const { done, total } = countDayTasks(schedules, categories, dateStr);

  const body =
    sections.length === 0 ? (
      <p className="py-6 text-[13px] text-text-subtle">일정 없음</p>
    ) : (
      sections.map((section) => (
        <div key={section.title} className="mb-[18px]">
          <h3 className="mb-2 text-[11.5px] font-semibold tracking-[0.02em] text-text-subtle">
            {section.title}
          </h3>
          <div className="flex flex-col gap-1.5">
            {section.items.map((s) => (
              <ScheduleCard
                key={s.id}
                schedule={s}
                categories={categories}
                onStatusChange={actions.onStatusChange}
                onClick={onScheduleClick}
                large
                action={<ActionMenu schedule={s} actions={actions} />}
              />
            ))}
          </div>
        </div>
      ))
    );

  return (
    <div className="@container flex-1 overflow-auto md:bg-surface">
      <div className="grid grid-cols-1 items-start gap-8 px-4 pt-3.5 pb-[120px] md:px-7 md:pt-5 md:pb-8 @min-[820px]:grid-cols-[minmax(0,1fr)_272px]">
        <div className="min-w-0">
          {/* 폰 머리 — 데스크톱은 캘린더 헤더에 제목과 완료 수를 둔다 */}
          <div className="mb-3.5 flex items-center justify-between md:hidden">
            <h4 className="flex items-center gap-2 text-base font-bold text-text">
              {format(currentDate, 'M월 d일 EEEE', { locale: ko })}
              <PillarBox dateStr={dateStr} small />
            </h4>
            {total > 0 && (
              <small className="text-[12.5px] text-text-subtle">
                {done}/{total} 완료
              </small>
            )}
          </div>
          {body}
        </div>
        <DaySide
          currentDate={currentDate}
          schedules={schedules}
          categories={categories}
          onSelectDay={onSelectDay}
          backlog={backlog}
          onAssignBacklog={(id) => onAssignBacklog(id, dateStr)}
        />
      </div>
    </div>
  );
}

function ArrowIcon({ d }: { d: string }) {
  return (
    <svg
      width={14}
      height={14}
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

const SIDE_H = 'mb-2 flex items-center justify-between text-[12.5px] font-semibold text-text';

/** 일 보기 옆 칸 — 미니 달력과 백로그 목록. 좁은 화면에서는 숨긴다 */
function DaySide({
  currentDate,
  schedules,
  categories,
  onSelectDay,
  backlog,
  onAssignBacklog,
}: {
  currentDate: Date;
  schedules: ScheduleRow[];
  categories: CategoryRow[];
  onSelectDay: (date: Date) => void;
  backlog: ScheduleRow[];
  onAssignBacklog: (id: number) => void;
}) {
  const [shownMonth, setShownMonth] = useState(() => startOfMonth(currentDate));
  const [trackedDate, setTrackedDate] = useState(currentDate);
  // 다른 날로 이동하면 미니 달력도 그 달로 맞춘다
  if (trackedDate !== currentDate) {
    setTrackedDate(currentDate);
    if (!isSameMonth(shownMonth, currentDate)) setShownMonth(startOfMonth(currentDate));
  }

  const selectedStr = format(currentDate, 'yyyy-MM-dd');
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const gridDays = eachDayOfInterval({
    start: startOfWeek(shownMonth, { weekStartsOn: WEEK_START }),
    end: endOfWeek(endOfMonth(shownMonth), { weekStartsOn: WEEK_START }),
  });
  const weekdayLabels = gridDays.slice(0, 7).map((d) => format(d, 'EEEEE', { locale: ko }));

  return (
    <aside className="sticky top-5 hidden max-h-[672px] flex-col gap-[22px] @min-[820px]:flex">
      <div>
        <div className={SIDE_H}>
          {format(shownMonth, 'yyyy년 M월')}
          <span className="flex gap-0.5 text-text-subtle">
            <button
              type="button"
              onClick={() => setShownMonth((m) => subMonths(m, 1))}
              className="rounded-[6px] p-0.5 transition hover:bg-surface-muted hover:text-text"
              aria-label="이전 달"
            >
              <ArrowIcon d="M15 6l-6 6 6 6" />
            </button>
            <button
              type="button"
              onClick={() => setShownMonth((m) => addMonths(m, 1))}
              className="rounded-[6px] p-0.5 transition hover:bg-surface-muted hover:text-text"
              aria-label="다음 달"
            >
              <ArrowIcon d="M9 6l6 6-6 6" />
            </button>
          </span>
        </div>
        <div className="grid grid-cols-7 gap-y-0.5 text-center text-[11.5px]">
          {weekdayLabels.map((label) => (
            <span key={label} className="pb-1 text-[10.5px] text-text-subtle">
              {label}
            </span>
          ))}
          {gridDays.map((day) => {
            const ds = format(day, 'yyyy-MM-dd');
            const selected = ds === selectedStr;
            const outside = !isSameMonth(day, shownMonth);
            const hasSchedule = schedules.some((s) => coversDate(s, ds));
            return (
              <button
                key={ds}
                type="button"
                onClick={() => onSelectDay(day)}
                className={`relative h-[30px] rounded-control transition ${
                  selected
                    ? 'bg-accent text-accent-fg'
                    : `hover:bg-surface-muted ${outside ? 'text-text-subtle opacity-55' : 'text-text'}`
                } ${ds === todayStr ? 'font-bold' : ''}`}
              >
                {format(day, 'd')}
                {hasSchedule && (
                  <span
                    className={`absolute bottom-[3px] left-1/2 -ml-[1.5px] h-[3px] w-[3px] rounded-full ${
                      selected ? 'bg-accent-fg' : 'bg-text-subtle'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className={SIDE_H}>
          백로그
          <span className="font-medium text-text-subtle">{backlog.length}개</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
          {backlog.map((s) => (
            <BacklogRow
              key={s.id}
              schedule={s}
              categories={categories}
              onAssign={() => onAssignBacklog(s.id)}
            />
          ))}
        </div>
        <Link
          href="/schedules/backlog"
          className="mt-2 flex flex-none items-center gap-0.5 py-1 text-[12px] text-text-muted transition hover:text-text"
        >
          백로그 전체 보기
          <svg
            width={13}
            height={13}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
      </div>
    </aside>
  );
}

function BacklogRow({
  schedule,
  categories,
  onAssign,
}: {
  schedule: ScheduleRow;
  categories: CategoryRow[];
  onAssign: () => void;
}) {
  const cat = categories.find((c) => c.id === schedule.category_id);
  const parent = cat?.parent_id != null ? categories.find((c) => c.id === cat.parent_id) : null;
  return (
    <div className="flex items-center gap-2 rounded-control border border-border bg-surface px-2 py-[7px]">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] text-text">{schedule.title}</div>
        {cat && (
          <div className="mt-[3px] flex gap-1">
            {parent && <CategoryBadge colorKey={parent.color} label={parent.name} />}
            <CategoryBadge colorKey={cat.color} label={cat.name} />
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onAssign}
        className="h-6 flex-none rounded-[6px] border border-border-strong bg-surface px-2 text-[11.5px] text-text-muted transition hover:bg-surface-muted hover:text-text"
      >
        이 날로
      </button>
    </div>
  );
}

/** 일정을 이벤트 → 기간 → 중요 → 카테고리별 섹션으로 분리 */
function buildDaySections(schedules: ScheduleRow[], categories: CategoryRow[]): Section[] {
  const isEvent = (s: ScheduleRow) => getScheduleType(s, categories) === 'event';

  // 섹션 안 정렬은 주간 뷰와 같은 규칙: 활성 일정이 위, 그 안에서 시각 있는 일정을 시작 시각 순으로 먼저 (#697)
  const isActive = (s: ScheduleRow) => s.status === 'in-progress' || s.status === 'todo';
  const timeFirst = (a: ScheduleRow, b: ScheduleRow) => {
    if (isActive(a) !== isActive(b)) return isActive(a) ? -1 : 1;
    return compareByStartTime(a, b);
  };

  const byCatThenStatus = (a: ScheduleRow, b: ScheduleRow) => {
    const timeDiff = timeFirst(a, b);
    if (timeDiff !== 0) return timeDiff;
    const orderA = lookupCategory(categories, a.category_id).sortOrder ?? 9999;
    const orderB = lookupCategory(categories, b.category_id).sortOrder ?? 9999;
    if (orderA !== orderB) return orderA - orderB;
    return compareByStatus(a, b);
  };

  // 0. 이벤트 (일정/이동 등)
  const events = schedules.filter(isEvent).sort(byCatThenStatus);

  // 1. 기간 일정 (이벤트 제외)
  const multiDay = schedules
    .filter((s) => !isEvent(s) && isMultiDaySchedule(s))
    .sort(byCatThenStatus);

  // 2. 중요 단일 일정 (기간·이벤트 제외)
  const importantSingle = schedules
    .filter((s) => !isEvent(s) && !isMultiDaySchedule(s) && s.important)
    .sort(byCatThenStatus);

  // 3. 나머지 → 최상위 카테고리별 그룹
  const regular = schedules
    .filter((s) => !isEvent(s) && !isMultiDaySchedule(s) && !s.important)
    .sort((a, b) => timeFirst(a, b) || compareByStatus(a, b));

  const grouped = new Map<string, ScheduleRow[]>();
  for (const s of regular) {
    const top = getScheduleTopCategoryName(s, categories) ?? '미분류';
    const list = grouped.get(top) ?? [];
    list.push(s);
    grouped.set(top, list);
  }

  const sortedCats = [...grouped.keys()].sort((a, b) => {
    if (a === '미분류') return 1;
    if (b === '미분류') return -1;
    const catA = categories.find((c) => c.name === a && c.parent_id === null);
    const catB = categories.find((c) => c.name === b && c.parent_id === null);
    return (catA?.sort_order ?? 999) - (catB?.sort_order ?? 999);
  });

  const sections: Section[] = [];
  if (events.length > 0) sections.push({ title: '일정', items: events });
  if (multiDay.length > 0) sections.push({ title: '기간 일정', items: multiDay });
  if (importantSingle.length > 0) sections.push({ title: '중요', items: importantSingle });
  for (const cat of sortedCats) {
    sections.push({ title: cat, items: grouped.get(cat) ?? [] });
  }

  return sections;
}

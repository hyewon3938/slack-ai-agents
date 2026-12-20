import type { ReactNode } from 'react';
import { format, startOfWeek, endOfWeek, isSameYear } from 'date-fns';
import { ko } from 'date-fns/locale';
import { WEEK_START } from '@/features/schedule/lib/calendar-utils';
import { getCalendarRange } from '@/features/schedule/hooks/use-calendar-navigation';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import type { CalendarView } from './calendar-header';
import { PillarBox, countDayTasks } from './day-view';

export interface HeaderTitle {
  title: ReactNode;
  mobileTitle: string;
  range?: ReactNode;
}

/** 헤더 제목 — 월·주는 연월, 주는 날짜 범위를 덧붙이고, 일은 날짜와 일진, 완료 수 */
export function getHeaderTitle(
  view: CalendarView,
  currentDate: Date,
  schedules: ScheduleRow[],
  categories: CategoryRow[],
): HeaderTitle {
  const monthTitle = format(currentDate, 'yyyy년 M월', { locale: ko });
  // 폰 헤더는 밀린 일 버튼까지 들어가 좁아서, 올해면 연도를 뺀다
  const mobileMonthTitle = isSameYear(currentDate, new Date())
    ? format(currentDate, 'M월', { locale: ko })
    : monthTitle;
  if (view === 'week') {
    const ws = startOfWeek(currentDate, { weekStartsOn: WEEK_START });
    const we = endOfWeek(currentDate, { weekStartsOn: WEEK_START });
    return {
      title: monthTitle,
      mobileTitle: mobileMonthTitle,
      range: `${format(ws, 'M/d')} – ${format(we, 'M/d')}`,
    };
  }
  if (view === 'day') {
    const dateStr = format(currentDate, 'yyyy-MM-dd');
    const { done, total } = countDayTasks(schedules, categories, dateStr);
    return {
      title: (
        <>
          {format(currentDate, 'M월 d일 EEEE', { locale: ko })}
          <PillarBox dateStr={dateStr} />
        </>
      ),
      mobileTitle: format(currentDate, 'M월 d일', { locale: ko }),
      range: total > 0 ? `${done}/${total} 완료` : undefined,
    };
  }
  return { title: monthTitle, mobileTitle: mobileMonthTitle };
}

/** 지금 보는 기간에 걸친 일정 수 — 필터 팝오버의 "N개 중 M개 표시"에 쓴다 */
export function countInView(view: CalendarView, currentDate: Date, list: ScheduleRow[]): number {
  const { from, to } =
    view === 'day'
      ? { from: format(currentDate, 'yyyy-MM-dd'), to: format(currentDate, 'yyyy-MM-dd') }
      : getCalendarRange(view, currentDate);
  return list.filter((s) => s.date && s.date <= to && (s.end_date ?? s.date) >= from).length;
}

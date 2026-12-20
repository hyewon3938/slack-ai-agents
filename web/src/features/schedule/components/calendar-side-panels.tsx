'use client';

import type { ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import type { OverdueAction, OverdueItem } from '@/features/schedule/lib/overdue';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { DayDetailPanel } from './day-detail-panel';
import { OverduePanel } from './overdue-panel';

interface DayDetailProps {
  /** 월 보기에서 고른 날짜. 없으면 일 상세를 그리지 않는다 */
  dateStr: string | null;
  schedules: ScheduleRow[];
  onScheduleClick: (schedule: ScheduleRow) => void;
  onStatusChange: (id: number, status: string) => void;
  onClose: () => void;
}

interface OverdueProps {
  open: boolean;
  items: OverdueItem[];
  today: string;
  onApply: (action: OverdueAction, items: OverdueItem[]) => Promise<boolean>;
  onClose: () => void;
}

interface CalendarSidePanelsProps {
  categories: CategoryRow[];
  dayDetail: DayDetailProps;
  overdue: OverdueProps;
}

/**
 * 캘린더 오른쪽 칸. 밀린 일 패널이 열려 있으면 그것을, 아니면 월 보기의 일 상세를 그린다.
 * 데스크톱 전용이고 폰은 CalendarSideSheets가 바텀시트로 띄운다.
 */
export function CalendarSidePanel({ categories, dayDetail, overdue }: CalendarSidePanelsProps) {
  if (overdue.open) {
    return (
      <div className="hidden md:sticky md:top-0 md:flex md:max-h-[calc(100vh-56px)] md:w-[340px] md:shrink-0 md:flex-col md:self-stretch">
        <OverduePanel
          items={overdue.items}
          categories={categories}
          today={overdue.today}
          onApply={overdue.onApply}
          onClose={overdue.onClose}
        />
      </div>
    );
  }
  if (!dayDetail.dateStr) return null;
  return (
    <div className="hidden md:sticky md:top-0 md:block md:max-h-[calc(100vh-160px)] md:w-80 md:shrink-0 md:self-stretch md:overflow-y-auto">
      <DayDetailPanel
        dateStr={dayDetail.dateStr}
        schedules={dayDetail.schedules}
        categories={categories}
        onScheduleClick={dayDetail.onScheduleClick}
        onStatusChange={dayDetail.onStatusChange}
        onClose={dayDetail.onClose}
      />
    </div>
  );
}

/** 폰에서 일 상세와 밀린 일을 바텀시트로 띄운다 */
export function CalendarSideSheets({ categories, dayDetail, overdue }: CalendarSidePanelsProps) {
  return (
    <>
      <BottomSheet open={!!dayDetail.dateStr && !overdue.open} onClose={dayDetail.onClose}>
        {dayDetail.dateStr && (
          <DayDetailPanel
            dateStr={dayDetail.dateStr}
            schedules={dayDetail.schedules}
            categories={categories}
            onScheduleClick={dayDetail.onScheduleClick}
            onStatusChange={dayDetail.onStatusChange}
            onClose={dayDetail.onClose}
            variant="sheet"
          />
        )}
      </BottomSheet>
      <BottomSheet open={overdue.open} onClose={overdue.onClose}>
        {overdue.open && (
          <OverduePanel
            items={overdue.items}
            categories={categories}
            today={overdue.today}
            onApply={overdue.onApply}
            onClose={overdue.onClose}
            variant="sheet"
          />
        )}
      </BottomSheet>
    </>
  );
}

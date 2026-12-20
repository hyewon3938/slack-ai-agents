'use client';

import { Suspense, useState, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { format, startOfWeek, endOfWeek } from 'date-fns';
import { ko } from 'date-fns/locale';
import { useSearchParams, useRouter } from 'next/navigation';
import { WEEK_START } from '@/features/schedule/lib/calendar-utils';
import {
  getCalendarRange,
  getInitialView,
} from '@/features/schedule/hooks/use-calendar-navigation';
import { useSchedules } from '@/features/schedule/hooks/use-schedules';
import { TabsSkeleton, ListSkeleton } from '@/components/ui/skeleton';
import { CalendarHeader } from '@/features/schedule/components/calendar-header';
import { MonthView } from '@/features/schedule/components/month-view';
import { DayDetailPanel } from '@/features/schedule/components/day-detail-panel';
import { WeekView } from '@/features/schedule/components/week-view';
import { DayView, PillarBox, countDayTasks } from '@/features/schedule/components/day-view';
import { FilterPopover } from '@/features/schedule/components/filter-popover';
import type { ScheduleActionHandlers } from '@/features/schedule/components/action-menu';
import { useBacklogList } from '@/features/schedule/hooks/use-backlog-list';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { DndCalendar } from '@/features/schedule/components/dnd-calendar';
import { MoveToast } from '@/features/schedule/components/move-toast';
import { useUndoShortcut } from '@/features/schedule/hooks/use-undo-shortcut';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Modal } from '@/components/ui/modal';
import { ScheduleForm } from '@/features/schedule/components/schedule-form';
import { DeleteReasonModal } from '@/features/schedule/components/delete-reason-modal';
import { RecurrenceProvider } from '@/features/schedule/components/recurrence-context';
import type { CalendarView } from '@/features/schedule/components/calendar-header';

interface HeaderTitle {
  title: ReactNode;
  mobileTitle: string;
  range?: ReactNode;
}

/** 헤더 제목 — 월·주는 연월, 주는 날짜 범위를 덧붙이고, 일은 날짜와 일진, 완료 수 */
function getHeaderTitle(
  view: CalendarView,
  currentDate: Date,
  schedules: ScheduleRow[],
  categories: CategoryRow[],
): HeaderTitle {
  const monthTitle = format(currentDate, 'yyyy년 M월', { locale: ko });
  if (view === 'week') {
    const ws = startOfWeek(currentDate, { weekStartsOn: WEEK_START });
    const we = endOfWeek(currentDate, { weekStartsOn: WEEK_START });
    return {
      title: monthTitle,
      mobileTitle: monthTitle,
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
  return { title: monthTitle, mobileTitle: monthTitle };
}

/** 지금 보는 기간에 걸친 일정 수 — 필터 팝오버의 "N개 중 M개 표시"에 쓴다 */
function countInView(view: CalendarView, currentDate: Date, list: ScheduleRow[]): number {
  const { from, to } =
    view === 'day'
      ? { from: format(currentDate, 'yyyy-MM-dd'), to: format(currentDate, 'yyyy-MM-dd') }
      : getCalendarRange(view, currentDate);
  return list.filter((s) => s.date && s.date <= to && (s.end_date ?? s.date) >= from).length;
}

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 p-4">
          <div className="mx-auto max-w-3xl">
            <ListSkeleton rows={5} rowHeight="h-20" />
          </div>
        </div>
      }
    >
      <CalendarContent />
    </Suspense>
  );
}

function CalendarContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const viewParam = searchParams.get('view') as CalendarView | null;
  const validViews: CalendarView[] = ['month', 'week', 'day'];
  const initialView = viewParam && validViews.includes(viewParam) ? viewParam : getInitialView();

  const {
    view,
    setView,
    currentDate,
    categories,
    selectedDate,
    editingSchedule,
    setEditingSchedule,
    showCreateModal,
    setShowCreateModal,
    selectedCategories,
    selectedSubcategories,
    selectedStatuses,
    loading,
    schedules,
    filteredSchedules,
    handlePrev,
    handleNext,
    handleToday,
    goToDate,
    refresh,
    handleStatusChange,
    handleToggleImportant,
    handleMove,
    undoLastMove,
    toast,
    dismissToast,
    handleCreate,
    handleUpdate,
    recurrenceMap,
    createRecurrence,
    submitOccurrence,
    endRecurrence,
    resumeRecurrence,
    handlePostpone,
    handleMoveToBacklog,
    deleteTarget,
    setDeleteTarget,
    requestDelete,
    confirmDelete,
    handleSelectDate,
    toggleCategory,
    toggleSubcategory,
    toggleStatus,
    clearFilters,
  } = useSchedules(initialView);

  const [formDirty, setFormDirty] = useState(false);

  const handleViewChange = useCallback(
    (v: CalendarView) => {
      setView(v);
      const params = new URLSearchParams(searchParams.toString());
      params.set('view', v);
      router.replace(`/schedules/calendar?${params.toString()}`, { scroll: false });
    },
    [setView, router, searchParams],
  );

  const handleBeforeClose = useCallback(
    () => !formDirty || confirm('수정 중인 내용이 있어. 닫을까?'),
    [formDirty],
  );

  useUndoShortcut(undoLastMove);

  const backlog = useBacklogList(view === 'day', refresh);
  const refreshBacklog = backlog.refresh;

  const actions: ScheduleActionHandlers = useMemo(
    () => ({
      onStatusChange: handleStatusChange,
      onToggleImportant: handleToggleImportant,
      onPostpone: handlePostpone,
      onMoveToBacklog: (id: number) => {
        // 저장이 끝난 뒤 옆 목록을 다시 받아야 옮긴 일정이 들어 있다
        void handleMoveToBacklog(id).then(() => {
          if (view === 'day') void refreshBacklog();
        });
      },
      onDelete: requestDelete,
    }),
    [
      handleStatusChange,
      handleToggleImportant,
      handlePostpone,
      handleMoveToBacklog,
      requestDelete,
      view,
      refreshBacklog,
    ],
  );

  // 되돌리기로 다시 날짜를 받은 일정은 목록을 새로 받기 전에도 옆 백로그에서 뺀다
  const visibleBacklog = backlog.items.filter(
    (b) => !schedules.some((s) => s.id === b.id && s.date),
  );

  const header = getHeaderTitle(view, currentDate, filteredSchedules, categories);

  if (loading) {
    return (
      <div className="flex flex-1 flex-col">
        <TabsSkeleton count={3} />
        <div className="flex-1 p-4">
          <div className="mx-auto max-w-3xl">
            <ListSkeleton rows={5} rowHeight="h-20" />
          </div>
        </div>
      </div>
    );
  }

  const deletingOccurrence =
    deleteTarget !== null &&
    schedules.some((s) => s.id === deleteTarget && s.recurrence_id != null);
  const editingRecurrence =
    editingSchedule?.recurrence_id != null
      ? (recurrenceMap.get(editingSchedule.recurrence_id) ?? null)
      : null;

  return (
    <RecurrenceProvider value={recurrenceMap}>
      <CalendarHeader
        view={view}
        onViewChange={handleViewChange}
        title={header.title}
        mobileTitle={header.mobileTitle}
        range={header.range}
        onPrev={handlePrev}
        onNext={handleNext}
        onToday={handleToday}
        onAdd={() => setShowCreateModal(true)}
        renderFilter={(iconOnly) => (
          <FilterPopover
            iconOnly={iconOnly}
            categories={categories}
            selectedCategories={selectedCategories}
            selectedSubcategories={selectedSubcategories}
            selectedStatuses={selectedStatuses}
            onToggleCategory={toggleCategory}
            onToggleSubcategory={toggleSubcategory}
            onToggleStatus={toggleStatus}
            onClearFilters={clearFilters}
            totalCount={countInView(view, currentDate, schedules)}
            shownCount={countInView(view, currentDate, filteredSchedules)}
          />
        )}
      />

      <DndCalendar schedules={filteredSchedules} onMove={handleMove}>
        <div
          className={`md:flex md:flex-1 md:min-h-0 ${view === 'month' && selectedDate ? '' : 'md:flex-col'}`}
        >
          <div
            className={
              view === 'month' && selectedDate ? 'flex-1' : 'md:flex md:flex-1 md:flex-col'
            }
          >
            {view === 'month' && (
              <MonthView
                currentDate={currentDate}
                schedules={filteredSchedules}
                categories={categories}
                selectedDate={selectedDate}
                onSelectDate={handleSelectDate}
                onScheduleClick={setEditingSchedule}
                onStatusChange={handleStatusChange}
              />
            )}
            {view === 'week' && (
              <WeekView
                currentDate={currentDate}
                schedules={filteredSchedules}
                categories={categories}
                selectedDate={selectedDate}
                onSelectDate={handleSelectDate}
                onScheduleClick={setEditingSchedule}
                actions={actions}
              />
            )}
            {view === 'day' && (
              <DayView
                currentDate={currentDate}
                schedules={filteredSchedules}
                categories={categories}
                onScheduleClick={setEditingSchedule}
                actions={actions}
                onSelectDay={goToDate}
                backlog={visibleBacklog}
                onAssignBacklog={backlog.assignDate}
              />
            )}
          </div>

          {/* 데스크탑: 사이드 패널 */}
          {view === 'month' && selectedDate && (
            <div className="hidden md:sticky md:top-0 md:block md:max-h-[calc(100vh-160px)] md:w-80 md:shrink-0 md:self-stretch md:overflow-y-auto">
              <DayDetailPanel
                dateStr={selectedDate}
                schedules={filteredSchedules}
                categories={categories}
                onScheduleClick={setEditingSchedule}
                onStatusChange={handleStatusChange}
                onClose={() => handleSelectDate(selectedDate)}
              />
            </div>
          )}
        </div>
      </DndCalendar>

      {/* 모바일: 바텀시트 */}
      <BottomSheet
        open={view === 'month' && !!selectedDate}
        onClose={() => selectedDate && handleSelectDate(selectedDate)}
      >
        {selectedDate && (
          <DayDetailPanel
            dateStr={selectedDate}
            schedules={filteredSchedules}
            categories={categories}
            onScheduleClick={setEditingSchedule}
            onStatusChange={handleStatusChange}
            onClose={() => handleSelectDate(selectedDate)}
            variant="sheet"
          />
        )}
      </BottomSheet>

      {/* 생성 모달 */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onBeforeClose={handleBeforeClose}
        title="일정 추가"
      >
        <ScheduleForm
          categories={categories}
          defaultDate={selectedDate ?? format(currentDate, 'yyyy-MM-dd')}
          onSubmit={handleCreate}
          canRepeat
          onCreateRecurrence={createRecurrence}
          onClose={() => setShowCreateModal(false)}
          onDirtyChange={setFormDirty}
        />
      </Modal>

      {/* 수정 모달 */}
      <Modal
        open={!!editingSchedule}
        onClose={() => setEditingSchedule(null)}
        onBeforeClose={handleBeforeClose}
        title="일정 수정"
      >
        {editingSchedule && (
          <ScheduleForm
            schedule={editingSchedule}
            categories={categories}
            onSubmit={handleUpdate}
            recurrence={editingRecurrence}
            onSubmitOccurrence={submitOccurrence}
            onEndRecurrence={endRecurrence}
            onResumeRecurrence={resumeRecurrence}
            onDelete={() => requestDelete(editingSchedule.id)}
            onClose={() => setEditingSchedule(null)}
            onDirtyChange={setFormDirty}
          />
        )}
      </Modal>

      {/* 삭제 사유 모달 — 삭제 확인의 유일한 지점 (#590) */}
      <DeleteReasonModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        isOccurrence={deletingOccurrence}
      />

      <MoveToast toast={toast} onUndo={undoLastMove} onDismiss={dismissToast} />
    </RecurrenceProvider>
  );
}

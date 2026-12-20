'use client';

import { Suspense, useState, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { useSearchParams, useRouter } from 'next/navigation';
import { getInitialView } from '@/features/schedule/hooks/use-calendar-navigation';
import { useSchedules } from '@/features/schedule/hooks/use-schedules';
import { TabsSkeleton, ListSkeleton } from '@/components/ui/skeleton';
import { CalendarHeader } from '@/features/schedule/components/calendar-header';
import { MonthView } from '@/features/schedule/components/month-view';
import { WeekView } from '@/features/schedule/components/week-view';
import { DayView } from '@/features/schedule/components/day-view';
import { FilterPopover } from '@/features/schedule/components/filter-popover';
import type { ScheduleActionHandlers } from '@/features/schedule/components/action-menu';
import { useBacklogList } from '@/features/schedule/hooks/use-backlog-list';
import { DndCalendar } from '@/features/schedule/components/dnd-calendar';
import { MoveToast } from '@/features/schedule/components/move-toast';
import { useUndoShortcut } from '@/features/schedule/hooks/use-undo-shortcut';
import { Modal } from '@/components/ui/modal';
import { ScheduleForm } from '@/features/schedule/components/schedule-form';
import { DeleteReasonModal } from '@/features/schedule/components/delete-reason-modal';
import { RecurrenceProvider } from '@/features/schedule/components/recurrence-context';
import type { CalendarView } from '@/features/schedule/components/calendar-header';
import {
  getHeaderTitle,
  countInView,
} from '@/features/schedule/components/calendar-header-title';
import {
  CalendarSidePanel,
  CalendarSideSheets,
} from '@/features/schedule/components/calendar-side-panels';
import { OverdueToast } from '@/features/schedule/components/overdue-toast';
import { useOverdue } from '@/features/schedule/hooks/use-overdue';
import { getTodayISO } from '@/lib/kst';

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

  const overdue = useOverdue({ schedules, onChanged: refresh });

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
  // 오른쪽 칸은 밀린 일 패널이 먼저이고, 월 보기에서 날짜를 고르면 그 날 일정을 보여 준다
  const dayDetailDate = view === 'month' ? selectedDate : null;
  const hasSidePanel = overdue.open || !!dayDetailDate;
  const sidePanelProps = {
    categories,
    dayDetail: {
      dateStr: dayDetailDate,
      schedules: filteredSchedules,
      onScheduleClick: setEditingSchedule,
      onStatusChange: handleStatusChange,
      onClose: () => selectedDate && handleSelectDate(selectedDate),
    },
    overdue: {
      open: overdue.open,
      items: overdue.items,
      today: getTodayISO(),
      onApply: overdue.apply,
      onClose: () => overdue.setOpen(false),
    },
  };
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
        overdueCount={overdue.count}
        overdueOpen={overdue.open}
        onOverdueClick={() => overdue.setOpen(!overdue.open)}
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
          className={`md:flex md:flex-1 md:min-h-0 ${hasSidePanel ? '' : 'md:flex-col'}`}
        >
          <div
            className={
              hasSidePanel && view === 'month'
                ? 'flex-1'
                : 'md:flex md:min-w-0 md:flex-1 md:flex-col'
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

          {/* 데스크톱: 오른쪽 칸 */}
          <CalendarSidePanel {...sidePanelProps} />
        </div>
      </DndCalendar>

      {/* 폰: 바텀시트 */}
      <CalendarSideSheets {...sidePanelProps} />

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
      <OverdueToast
        toast={overdue.toast}
        onUndo={overdue.undoLast}
        onDismiss={overdue.dismissToast}
        sheetOpen={overdue.open}
      />
    </RecurrenceProvider>
  );
}

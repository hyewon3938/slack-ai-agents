'use client';

import { useState, useCallback } from 'react';
import { getCategoryVars } from '@/lib/types';
import { getTodayISO } from '@/lib/kst';
import { useBacklog } from '@/features/schedule/hooks/use-backlog';
import { Modal } from '@/components/ui/modal';
import { ScheduleForm } from '@/features/schedule/components/schedule-form';
import { DeleteReasonModal } from '@/features/schedule/components/delete-reason-modal';
import { StatusBadge } from '@/features/schedule/components/status-badge';

export function BacklogPanel() {
  const {
    schedules,
    categories,
    editingSchedule,
    setEditingSchedule,
    showCreateModal,
    setShowCreateModal,
    loading,
    grouped,
    sortedCategories,
    handleAssignDate,
    handleUpdate,
    deleteTarget,
    setDeleteTarget,
    requestDelete,
    confirmDelete,
    handleCreate,
  } = useBacklog();

  const [formDirty, setFormDirty] = useState(false);
  const handleBeforeClose = useCallback(
    () => !formDirty || confirm('수정 중인 내용이 있어. 닫을까?'),
    [formDirty],
  );

  const handleAddToToday = (id: number) => {
    handleAssignDate(id, getTodayISO());
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4">
        <div className="mb-4 h-8 w-32 animate-pulse rounded bg-border" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="mb-4 space-y-2">
            <div className="h-6 w-24 animate-pulse rounded-full bg-border" />
            <div className="h-16 animate-pulse rounded-card bg-surface-muted" />
            <div className="h-16 animate-pulse rounded-card bg-surface-muted" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="border-b border-border bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <h2 className="text-lg font-bold text-text">
            백로그 <span className="text-sm font-normal text-text-subtle">({schedules.length}건)</span>
          </h2>
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-control bg-accent px-3 text-[13px] font-medium text-accent-fg transition hover:opacity-90"
          >
            + 추가
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl overflow-hidden p-4">
        {schedules.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-text-muted">백로그 없음</p>
            <p className="mt-1 text-sm text-text-subtle">날짜 없이 추가된 일정이 여기에 표시돼</p>
          </div>
        ) : (
          <div className="space-y-6">
            {sortedCategories.map((cat) => {
              const items = grouped.get(cat) ?? [];
              const catRow = categories.find((c) => c.name === cat);
              const colorKey = catRow?.color ?? 'gray';

              return (
                <div key={cat}>
                  <h3
                    className="cat-color mb-2 inline-block rounded-full bg-cat px-3 py-1 text-xs font-semibold text-cat-fg"
                    style={getCategoryVars(colorKey)}
                  >
                    {cat} ({items.length})
                  </h3>

                  <div className="space-y-1.5">
                    {items.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center gap-3 rounded-card border border-border bg-surface px-3 py-2.5 max-md:flex-wrap"
                      >
                        <div
                          className="min-w-0 flex-1 cursor-pointer"
                          onClick={() => setEditingSchedule(s)}
                        >
                          <div className="flex items-center gap-2">
                            {s.important && <span className="shrink-0 text-star">★</span>}
                            <span className="text-sm font-medium text-text">{s.title}</span>
                            <StatusBadge status={s.status} />
                          </div>
                          {s.memo && (
                            <p className="mt-1 whitespace-pre-wrap text-xs text-text-muted">
                              {s.memo}
                            </p>
                          )}
                        </div>

                        <button
                          onClick={() => handleAddToToday(s.id)}
                          className="h-7 shrink-0 rounded-control border border-border-strong bg-surface px-2.5 text-xs text-text-muted transition hover:bg-surface-muted hover:text-text"
                        >
                          오늘 추가
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 생성 모달 */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onBeforeClose={handleBeforeClose}
        title="백로그 추가"
      >
        <ScheduleForm
          categories={categories}
          defaultDate={null}
          onSubmit={handleCreate}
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
      />

      {/* 모바일 FAB */}
      <button
        onClick={() => setShowCreateModal(true)}
        className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-2xl text-accent-fg shadow-elevated transition active:scale-95 md:hidden"
      >
        +
      </button>
    </>
  );
}

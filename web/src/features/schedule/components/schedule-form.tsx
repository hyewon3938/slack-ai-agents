'use client';

import { useState, useCallback, useEffect } from 'react';
import type { ScheduleRow } from '@/features/schedule/lib/types';
import { SCHEDULE_STATUSES, STATUS_LABELS } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { getCategoryVars } from '@/lib/types';

const CAT_CHIP = 'cat-color rounded-full bg-cat px-3 py-1.5 text-xs font-medium text-cat-fg transition';
const CAT_CHIP_ON = 'outline-2 outline-offset-2 outline-cat-bar';
const CAT_CHIP_OFF = 'opacity-60 hover:opacity-100';

interface ScheduleFormProps {
  schedule?: ScheduleRow | null;
  categories: CategoryRow[];
  defaultDate?: string | null;
  onSubmit: (data: Partial<ScheduleRow>) => Promise<void>;
  // 실제 삭제가 아니라 삭제 사유 모달을 여는 트리거 (#590)
  onDelete?: () => void;
  onClose: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/** categoryId가 가리키는 카테고리의 최상위(parent_id IS NULL) id */
const getTopCategoryId = (categoryId: number | null, categories: CategoryRow[]): number | null => {
  if (categoryId == null) return null;
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat) return null;
  return cat.parent_id ?? cat.id;
};

/** categoryId가 가리키는 카테고리의 type (child 우선, 없으면 parent) */
const getCategoryTypeById = (
  categoryId: number | null,
  categories: CategoryRow[],
): string | null => {
  if (categoryId == null) return null;
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat) return null;
  if (cat.type) return cat.type;
  const top = categories.find((c) => c.id === cat.parent_id);
  return top?.type ?? null;
};

export function ScheduleForm({
  schedule,
  categories,
  defaultDate,
  onSubmit,
  onDelete,
  onClose,
  onDirtyChange,
}: ScheduleFormProps) {
  const [title, setTitle] = useState(schedule?.title ?? '');
  const [date, setDate] = useState(schedule?.date ?? defaultDate ?? '');
  const [endDate, setEndDate] = useState(schedule?.end_date ?? '');
  const [showEndDate, setShowEndDate] = useState(!!schedule?.end_date);
  const [startTime, setStartTime] = useState(schedule?.start_time ?? '');
  const [endTime, setEndTime] = useState(schedule?.end_time ?? '');
  const [showTime, setShowTime] = useState(!!schedule?.start_time);
  const [status, setStatus] = useState(schedule?.status ?? 'todo');
  const [categoryId, setCategoryId] = useState<number | null>(schedule?.category_id ?? null);
  // child가 선택돼 있으면 그 parent를 펼침. parent만 선택 또는 null이면 펼침 없음.
  const initialExpandedTop = (() => {
    if (!schedule?.category_id) return null;
    const cat = categories.find((c) => c.id === schedule.category_id);
    return cat?.parent_id ?? null;
  })();
  const [expandedTopId, setExpandedTopId] = useState<number | null>(initialExpandedTop);
  const [memo, setMemo] = useState(schedule?.memo ?? '');
  const [important, setImportant] = useState(schedule?.important ?? false);
  const [saving, setSaving] = useState(false);

  const parentCategories = categories.filter((c) => c.parent_id === null);
  const getChildrenById = (parentId: number) => categories.filter((c) => c.parent_id === parentId);
  const topCategoryId = getTopCategoryId(categoryId, categories);
  const categoryType = getCategoryTypeById(categoryId, categories);

  const isDirty = useCallback(() => {
    if (!schedule) {
      return !!(
        title ||
        date ||
        endDate ||
        startTime ||
        endTime ||
        memo ||
        categoryId != null ||
        important
      );
    }
    return (
      title !== (schedule.title ?? '') ||
      date !== (schedule.date ?? '') ||
      endDate !== (schedule.end_date ?? '') ||
      startTime !== (schedule.start_time ?? '') ||
      endTime !== (schedule.end_time ?? '') ||
      status !== schedule.status ||
      categoryId !== (schedule.category_id ?? null) ||
      memo !== (schedule.memo ?? '') ||
      important !== (schedule.important ?? false)
    );
  }, [title, date, endDate, startTime, endTime, status, categoryId, memo, important, schedule]);

  useEffect(() => {
    onDirtyChange?.(isDirty());
  }, [isDirty, onDirtyChange]);

  const handleClose = useCallback(() => {
    if (isDirty() && !confirm('수정 중인 내용이 있어. 닫을까?')) return;
    onClose();
  }, [isDirty, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    // 종료일이 시작일보다 이전이면 경고
    if (showEndDate && endDate && date && endDate < date) {
      alert('종료일은 시작일 이후여야 해');
      return;
    }

    const hasEndDate = showEndDate && !!endDate && endDate !== date;
    if (showTime && endTime && !startTime) {
      alert('끝 시각은 시작 시각을 넣어야 저장할 수 있어');
      return;
    }
    // 하루 일정만 순서를 확인한다. 여러 날 일정의 끝 시각은 끝 날 기준이라 시작 시각보다 앞설 수 있다
    if (showTime && !hasEndDate && startTime && endTime && endTime < startTime) {
      alert('끝 시각은 시작 시각 이후여야 해');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        date: date || null,
        end_date: showEndDate && endDate ? endDate : null,
        start_time: showTime && startTime ? startTime : null,
        end_time: showTime && startTime && endTime ? endTime : null,
        status,
        category_id: categoryId,
        memo: memo || null,
        important,
      });
      onClose();
    } catch {
      alert('저장에 실패했어');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* 제목 */}
      <div>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="일정 제목"
          autoFocus
          required
          className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-base text-text placeholder:text-text-subtle focus:border-text focus:shadow-[0_0_0_3px_var(--selected)] focus:outline-none"
        />
      </div>

      {/* 날짜 */}
      <div>
        <label className="mb-1 block text-xs text-text-muted">날짜</label>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-text focus:outline-none"
        />
      </div>

      {/* 종료일·시각 추가 링크 — 열지 않은 것만 나란히 둔다 */}
      {(!showEndDate || !showTime) && (
        <div className="flex gap-4">
          {!showEndDate && (
            <button type="button" onClick={() => setShowEndDate(true)} className="text-xs text-text-muted underline-offset-2 hover:text-text hover:underline">
              + 종료일 추가
            </button>
          )}
          {!showTime && (
            <button type="button" onClick={() => setShowTime(true)} className="text-xs text-text-muted underline-offset-2 hover:text-text hover:underline">
              + 시각 추가
            </button>
          )}
        </div>
      )}

      {/* 종료일 */}
      {showEndDate && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs text-text-muted">종료일</label>
            <button
              type="button"
              onClick={() => {
                setShowEndDate(false);
                setEndDate('');
              }}
              className="text-xs text-text-subtle hover:text-danger"
            >
              종료일 제거
            </button>
          </div>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-text focus:outline-none"
          />
        </div>
      )}

      {/* 시각 — 끝 시각은 선택 */}
      {showTime && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs text-text-muted">시각</label>
            <button
              type="button"
              onClick={() => {
                setShowTime(false);
                setStartTime('');
                setEndTime('');
              }}
              className="text-xs text-text-subtle hover:text-danger"
            >
              시각 제거
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="time"
              aria-label="시작 시각"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                if (!e.target.value) setEndTime('');
              }}
              className="block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-text focus:outline-none"
            />
            <input
              type="time"
              aria-label="끝 시각 (선택)"
              title="끝 시각 (선택)"
              value={endTime}
              disabled={!startTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-text focus:outline-none disabled:opacity-50"
            />
          </div>
          {showEndDate && endDate && endDate !== date && (
            <p className="mt-1 text-[11.5px] text-text-subtle">
              시작 시각은 첫날, 끝 시각은 마지막 날 기준이야
            </p>
          )}
        </div>
      )}

      {/* 상태 — event 타입 카테고리는 상태 변경 불필요 */}
      {categoryType !== 'event' && (
        <div>
          <label className="mb-1 block text-xs text-text-muted">상태</label>
          <div className="flex gap-1">
            {SCHEDULE_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  status === s
                    ? 'bg-accent text-accent-fg'
                    : 'bg-surface-muted text-text-muted hover:text-text'
                }`}
              >
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 카테고리 */}
      <div>
        <label className="mb-2 block text-xs text-text-muted">카테고리</label>
        <div className="flex flex-wrap gap-1.5">
          {expandedTopId != null ? (
            <>
              {/* 펼쳐진 상위 카테고리 */}
              {(() => {
                const parent = parentCategories.find((c) => c.id === expandedTopId);
                if (!parent) return null;
                return (
                  <button
                    type="button"
                    onClick={() => setExpandedTopId(null)}
                    className={`${CAT_CHIP} ${CAT_CHIP_ON}`}
                    style={getCategoryVars(parent.color)}
                  >
                    {parent.name} ▾
                  </button>
                );
              })()}
            </>
          ) : (
            <>
              {/* 없음 버튼 */}
              <button
                type="button"
                onClick={() => {
                  setCategoryId(null);
                  setExpandedTopId(null);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  categoryId == null
                    ? 'bg-surface-muted text-text outline-2 outline-offset-2 outline-text'
                    : 'bg-surface-muted text-text-subtle opacity-70 hover:opacity-100'
                }`}
              >
                없음
              </button>
              {/* 상위 카테고리 버튼들 */}
              {parentCategories.map((c) => {
                const selected = topCategoryId === c.id;
                const children = getChildrenById(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCategoryId(c.id);
                      setExpandedTopId(children.length > 0 ? c.id : null);
                    }}
                    className={`${CAT_CHIP} ${selected ? CAT_CHIP_ON : CAT_CHIP_OFF}`}
                    style={getCategoryVars(c.color)}
                  >
                    {c.name}
                  </button>
                );
              })}
            </>
          )}
        </div>
        {/* 하위 카테고리 목록 */}
        {expandedTopId != null && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {getChildrenById(expandedTopId).map((sub) => {
              const selected = categoryId === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setCategoryId(selected ? expandedTopId : sub.id)}
                  className={`${CAT_CHIP} ${selected ? CAT_CHIP_ON : CAT_CHIP_OFF}`}
                  style={getCategoryVars(sub.color)}
                >
                  {sub.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 중요 */}
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={important}
          onChange={(e) => setImportant(e.target.checked)}
          className="h-4 w-4 rounded accent-[var(--star)]"
        />
        <span className="text-sm text-text">중요 표시 ★</span>
      </label>

      {/* 메모 */}
      <div>
        <label className="mb-1 block text-xs text-text-muted">메모</label>
        <textarea
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="메모 (선택)"
          rows={5}
          className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-subtle focus:border-text focus:outline-none md:min-h-[180px]"
        />
      </div>

      {/* 버튼 */}
      <div className="flex gap-2">
        {onDelete && schedule && (
          /* 삭제 확인은 사유 모달(DeleteReasonModal) 단일 지점 — 여기에 confirm 추가 금지 (#590) */
          <button
            type="button"
            onClick={() => onDelete()}
            className="rounded-control px-4 py-2.5 text-sm font-medium text-danger transition hover:bg-[color-mix(in_srgb,var(--danger)_8%,transparent)]"
          >
            삭제
          </button>
        )}
        <div className="flex-1" />
        <button
          type="button"
          onClick={handleClose}
          className="rounded-control px-4 py-2.5 text-sm font-medium text-text-muted transition hover:bg-surface-muted"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="rounded-control bg-accent px-5 py-2.5 text-sm font-medium text-accent-fg transition hover:opacity-90 disabled:opacity-50"
        >
          {saving ? '저장중...' : schedule ? '수정' : '추가'}
        </button>
      </div>
    </form>
  );
}

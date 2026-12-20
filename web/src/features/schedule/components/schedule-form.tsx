'use client';

import { useState, useCallback, useEffect } from 'react';
import { getTodayISO } from '@/lib/kst';
import type {
  OccurrenceSubmit,
  RecurrencePattern,
  RecurrenceRow,
  RecurrenceScope,
  ScheduleRow,
} from '@/features/schedule/lib/types';
import {
  SCHEDULE_STATUSES,
  STATUS_LABELS,
  formatRecurrence,
  isOccurrenceContentChanged,
  isSamePattern,
  withRo,
} from '@/features/schedule/lib/types';
import type { RecurrenceInput } from '@/features/schedule/lib/queries';
import { RepeatIcon } from './recurrence-context';
import {
  EndRecurrenceDialog,
  RecurrencePatternFields,
  ScopeDialog,
  dayOf,
  isPatternComplete,
  weekdayOf,
} from './recurrence-fields';
import type { CategoryRow } from '@/lib/types';
import { getCategoryVars } from '@/lib/types';

const CAT_CHIP =
  'cat-color rounded-full bg-cat px-3 py-1.5 text-xs font-medium text-cat-fg transition';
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
  /** 수정 중인 일정이 반복 회차일 때 그 규칙. 아직 못 받았으면 null */
  recurrence?: RecurrenceRow | null;
  /** 새 일정에서 반복을 켤 수 있는지. 백로그 폼은 끈다 */
  canRepeat?: boolean;
  onCreateRecurrence?: (input: RecurrenceInput) => Promise<void>;
  /** 반복 회차 저장. scope는 내용을 고쳤을 때만, pattern은 규칙을 바꿨을 때만 값이 있다 */
  onSubmitOccurrence?: (input: OccurrenceSubmit) => Promise<void>;
  onEndRecurrence?: () => Promise<void>;
  onResumeRecurrence?: () => Promise<void>;
}

const LINK = 'text-xs text-text-muted underline-offset-2 hover:text-text hover:underline';

const pickPattern = (r: RecurrencePattern): RecurrencePattern => ({
  kind: r.kind,
  weekdays: r.weekdays,
  month_day: r.month_day,
});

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
  recurrence = null,
  canRepeat = false,
  onCreateRecurrence,
  onSubmitOccurrence,
  onEndRecurrence,
  onResumeRecurrence,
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

  // 반복 (#708). 새 일정은 repeatOn으로 켜고, 회차는 반복 설정을 펼쳐 규칙을 고친다
  const isOccurrence = schedule?.recurrence_id != null;
  const [repeatOn, setRepeatOn] = useState(false);
  const [pattern, setPattern] = useState<RecurrencePattern>({
    kind: 'daily',
    weekdays: null,
    month_day: null,
  });
  const [showRuleEdit, setShowRuleEdit] = useState(false);
  const [pendingData, setPendingData] = useState<Partial<ScheduleRow> | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ruleChanged =
    isOccurrence && showRuleEdit && !!recurrence && !isSamePattern(pattern, recurrence);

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
        important ||
        repeatOn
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
      important !== (schedule.important ?? false) ||
      ruleChanged
    );
  }, [
    title,
    date,
    endDate,
    startTime,
    endTime,
    status,
    categoryId,
    memo,
    important,
    schedule,
    repeatOn,
    ruleChanged,
  ]);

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

    const data: Partial<ScheduleRow> = {
      title: title.trim(),
      date: date || null,
      end_date: showEndDate && endDate ? endDate : null,
      start_time: showTime && startTime ? startTime : null,
      end_time: showTime && startTime && endTime ? endTime : null,
      status,
      category_id: categoryId,
      memo: memo || null,
      important,
    };

    if (schedule && isOccurrence && onSubmitOccurrence) {
      if (ruleChanged && !isPatternComplete(pattern)) {
        alert('반복 규칙을 끝까지 골라줘');
        return;
      }
      // 내용을 고쳤으면 바꿀 범위를 먼저 묻는다. 날짜·상태·규칙만 바꾸면 묻지 않는다.
      // 끝난 반복은 앞으로 만들 회차가 없으므로 묻지 않고 이 회차만 고친다
      if (isOccurrenceContentChanged(schedule, data) && !recurrence?.paused) {
        setPendingData(data);
        return;
      }
      await save(() =>
        onSubmitOccurrence({ data, scope: null, pattern: ruleChanged ? pattern : null }),
      );
      return;
    }

    if (!schedule && repeatOn && onCreateRecurrence && date) {
      if (!isPatternComplete(pattern)) {
        alert('매주 반복은 요일을 하나 이상 골라줘');
        return;
      }
      await save(() =>
        onCreateRecurrence({
          title: data.title as string,
          category_id: categoryId,
          memo: data.memo ?? null,
          important,
          start_time: data.start_time ?? null,
          end_time: data.end_time ?? null,
          kind: pattern.kind,
          weekdays: pattern.kind === 'weekly' ? pattern.weekdays : null,
          month_day: pattern.kind === 'monthly' ? dayOf(date) : null,
          start_date: date,
        }),
      );
      return;
    }

    await save(() => onSubmit(data));
  };

  const save = async (fn: () => Promise<void>) => {
    setSaving(true);
    try {
      await fn();
      onClose();
    } catch (e) {
      alert(e instanceof Error && e.message ? e.message : '저장에 실패했어');
    } finally {
      setSaving(false);
    }
  };

  const handleScopeConfirm = async (scope: RecurrenceScope) => {
    const data = pendingData;
    setPendingData(null);
    if (!data || !onSubmitOccurrence) return;
    await save(() => onSubmitOccurrence({ data, scope, pattern: ruleChanged ? pattern : null }));
  };

  // 날짜를 바꾸면 반복 기본값도 새 날짜에 맞춘다. 날짜를 지우면 반복을 접는다
  const handleDateChange = (value: string) => {
    if (!schedule && repeatOn) {
      if (!value) setRepeatOn(false);
      else
        setPattern((p) => {
          if (p.kind === 'monthly') return { ...p, month_day: dayOf(value) };
          if (
            p.kind === 'weekly' &&
            date &&
            p.weekdays?.length === 1 &&
            p.weekdays[0] === weekdayOf(date)
          )
            return { ...p, weekdays: [weekdayOf(value)] };
          return p;
        });
    }
    setDate(value);
  };

  const startRepeat = () => {
    setRepeatOn(true);
    setPattern({ kind: 'daily', weekdays: null, month_day: null });
    setShowEndDate(false);
    setEndDate('');
    setStatus('todo');
  };

  const toggleRuleEdit = () => {
    if (!showRuleEdit && recurrence) setPattern(pickPattern(recurrence));
    setShowRuleEdit((v) => !v);
  };

  const handleEndConfirm = async () => {
    if (!onEndRecurrence) return;
    setBusy(true);
    try {
      await onEndRecurrence();
      setEndOpen(false);
      onClose();
    } catch {
      alert('반복을 끝내지 못했어');
    } finally {
      setBusy(false);
    }
  };

  const handleResume = async () => {
    if (!onResumeRecurrence) return;
    setBusy(true);
    try {
      await onResumeRecurrence();
    } catch {
      alert('반복을 다시 시작하지 못했어');
    } finally {
      setBusy(false);
    }
  };

  const occurrenceDateLabel = schedule?.occurrence_date
    ? `${Number(schedule.occurrence_date.slice(5, 7))}/${Number(schedule.occurrence_date.slice(8, 10))}`
    : '';
  const showRepeatLink = canRepeat && !schedule && !!onCreateRecurrence && !!date && !repeatOn;
  const showEndDateLink = !showEndDate && !repeatOn;

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 반복 회차 머리 줄 */}
        {isOccurrence && (
          <div className="flex items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-2 text-[12.5px] text-text-muted">
            <RepeatIcon className="h-[13px] w-[13px] shrink-0" />
            <span className="min-w-0 flex-1">
              {recurrence ? (
                <b className="font-semibold text-text">{formatRecurrence(recurrence)}</b>
              ) : null}{' '}
              반복 · {recurrence?.paused ? '끝남' : `${occurrenceDateLabel} 회차`}
            </span>
            {recurrence?.paused && onResumeRecurrence && (
              <button type="button" onClick={handleResume} disabled={busy} className={LINK}>
                다시 시작
              </button>
            )}
            {recurrence && !recurrence.paused && onSubmitOccurrence && (
              <button type="button" onClick={toggleRuleEdit} className={LINK}>
                {showRuleEdit ? '설정 접기' : '반복 설정'}
              </button>
            )}
          </div>
        )}

        {/* 회차의 반복 규칙 고치기 */}
        {isOccurrence && showRuleEdit && recurrence && !recurrence.paused && (
          <div className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-surface-muted p-3">
            <span className="text-xs text-text-muted">반복 규칙</span>
            <RecurrencePatternFields
              pattern={pattern}
              onChange={setPattern}
              baseDate={schedule?.occurrence_date ?? schedule?.date ?? recurrence.start_date}
              monthDayEditable
            />
            {ruleChanged && isPatternComplete(pattern) && (
              <p className="text-xs text-text-muted">
                저장하면 오늘 이후 손대지 않은 회차가 {withRo(formatRecurrence(pattern))} 옮겨져.
              </p>
            )}
          </div>
        )}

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
          <label className="mb-1 block text-xs text-text-muted">
            {repeatOn ? '시작일' : '날짜'}
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
            className="block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-text focus:outline-none"
          />
        </div>

        {/* 종료일·시각 추가 링크 — 열지 않은 것만 나란히 둔다 */}
        {(showEndDateLink || !showTime || showRepeatLink) && (
          <div className="flex gap-4">
            {showEndDateLink && (
              <button
                type="button"
                onClick={() => setShowEndDate(true)}
                className="text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
              >
                + 종료일 추가
              </button>
            )}
            {!showTime && (
              <button
                type="button"
                onClick={() => setShowTime(true)}
                className="text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
              >
                + 시각 추가
              </button>
            )}
            {showRepeatLink && (
              <button type="button" onClick={startRepeat} className={LINK}>
                + 반복 추가
              </button>
            )}
          </div>
        )}

        {/* 새 일정의 반복 */}
        {repeatOn && !schedule && (
          <div className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-surface-muted p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-muted">반복</span>
              <button
                type="button"
                onClick={() => setRepeatOn(false)}
                className="text-xs text-text-subtle hover:text-danger"
              >
                반복 빼기
              </button>
            </div>
            <RecurrencePatternFields pattern={pattern} onChange={setPattern} baseDate={date} />
            <p className="text-xs text-text-muted">
              {date && date < getTodayISO()
                ? '지난 날짜는 건너뛰고 오늘부터 다음 달 말까지 회차를 미리 만들어 둘게.'
                : '다음 달 말까지 회차를 미리 만들어 둘게.'}
            </p>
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
        {categoryType !== 'event' && !repeatOn && (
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
          {isOccurrence && recurrence && !recurrence.paused && onEndRecurrence && (
            <button
              type="button"
              onClick={() => setEndOpen(true)}
              className="rounded-control px-3 py-2.5 text-sm font-medium text-text-muted transition hover:bg-surface-muted hover:text-text"
            >
              반복 끝내기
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
      {pendingData && (
        <ScopeDialog
          open
          date={schedule?.occurrence_date ?? schedule?.date ?? ''}
          onCancel={() => setPendingData(null)}
          onConfirm={handleScopeConfirm}
        />
      )}
      {endOpen && recurrence && (
        <EndRecurrenceDialog
          open
          recurrence={recurrence}
          busy={busy}
          onCancel={() => setEndOpen(false)}
          onConfirm={handleEndConfirm}
        />
      )}
    </>
  );
}

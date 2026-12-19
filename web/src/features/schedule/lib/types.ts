import type { CategoryRow } from '@/lib/types';

export interface ScheduleRow {
  id: number;
  title: string;
  date: string | null;
  end_date: string | null;
  status: string;
  /** 일정에 직접 매핑된 카테고리 id (FK → categories.id). 미지정 시 null */
  category_id: number | null;
  memo: string | null;
  important: boolean;
  created_at?: string;
}

export type ScheduleStatus = 'todo' | 'in-progress' | 'done' | 'cancelled';

export const SCHEDULE_STATUSES: ScheduleStatus[] = ['todo', 'in-progress', 'done', 'cancelled'];

const VALID_STATUSES = new Set<string>(SCHEDULE_STATUSES);

/** status 값이 유효한지 검증 */
export function isValidStatus(value: unknown): value is ScheduleStatus {
  return typeof value === 'string' && VALID_STATUSES.has(value);
}

/** 상태 정렬 순서: 진행중 → 할일 → 완료 → 취소 */
const STATUS_ORDER: Record<string, number> = {
  'in-progress': 0,
  todo: 1,
  done: 2,
  cancelled: 3,
};

/** 상태 기준 정렬 비교 함수 */
export function compareByStatus(a: ScheduleRow, b: ScheduleRow): number {
  return (STATUS_ORDER[a.status] ?? 4) - (STATUS_ORDER[b.status] ?? 4);
}

export const STATUS_LABELS: Record<ScheduleStatus, string> = {
  todo: '할 일',
  'in-progress': '진행 중',
  done: '완료',
  cancelled: '취소',
};

/** 상태 배지를 누를 때 넘어가는 다음 상태 (cancelled는 순환에 없음) */
export const NEXT_STATUS: Record<string, string> = {
  todo: 'in-progress',
  'in-progress': 'done',
  done: 'todo',
};

/** 기간 일정 여부 */
export function isMultiDaySchedule(s: ScheduleRow): boolean {
  return !!s.end_date && s.end_date !== s.date;
}

/** 카테고리 id에서 type/sort_order/최상위/최상위이름 lookup. type은 child가 비어있으면 parent 상속. */
export const lookupCategory = (
  categories: CategoryRow[],
  categoryId: number | null,
): {
  type: string | null;
  sortOrder: number | null;
  topId: number | null;
  topName: string | null;
} => {
  if (categoryId == null) return { type: null, sortOrder: null, topId: null, topName: null };
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat) return { type: null, sortOrder: null, topId: null, topName: null };
  const top = cat.parent_id == null ? cat : categories.find((c) => c.id === cat.parent_id);
  return {
    type: cat.type ?? top?.type ?? null,
    sortOrder: top?.sort_order ?? cat.sort_order ?? null,
    topId: top?.id ?? cat.id,
    topName: top?.name ?? cat.name ?? null,
  };
};

/** 일정의 카테고리 타입 (event/task 등) — 없으면 null */
export const getScheduleType = (s: ScheduleRow, categories: CategoryRow[]): string | null =>
  lookupCategory(categories, s.category_id).type;

/** 일정의 최상위 카테고리 이름 — 없으면 null */
export const getScheduleTopCategoryName = (
  s: ScheduleRow,
  categories: CategoryRow[],
): string | null => lookupCategory(categories, s.category_id).topName;

/**
 * 일정 우선순위 정렬:
 * event 유형 → 기간 일정 → 활성(진행중·할일) → 중요 → 상태순 → 최상위 카테고리 순서
 */
export function compareSchedulePriority(
  a: ScheduleRow,
  b: ScheduleRow,
  categories: CategoryRow[],
): number {
  const lookupA = lookupCategory(categories, a.category_id);
  const lookupB = lookupCategory(categories, b.category_id);

  // 1. event 타입 최상위
  const aEvent = lookupA.type === 'event';
  const bEvent = lookupB.type === 'event';
  if (aEvent !== bEvent) return aEvent ? -1 : 1;

  // 2. 기간 일정
  const aMulti = isMultiDaySchedule(a);
  const bMulti = isMultiDaySchedule(b);
  if (aMulti !== bMulti) return aMulti ? -1 : 1;

  // 3. 활성(진행중/할일) vs 완료/취소 — 활성이 위
  const aActive = a.status === 'in-progress' || a.status === 'todo';
  const bActive = b.status === 'in-progress' || b.status === 'todo';
  if (aActive !== bActive) return aActive ? -1 : 1;

  // 4. 같은 그룹 내에서 중요 일정 우선
  if (a.important !== b.important) return a.important ? -1 : 1;

  // 5. 상태순 (진행중 > 할일, 완료 > 취소)
  const statusDiff = compareByStatus(a, b);
  if (statusDiff !== 0) return statusDiff;

  // 6. 최상위 카테고리 sort_order
  const orderA = lookupA.sortOrder ?? 9999;
  const orderB = lookupB.sortOrder ?? 9999;
  return orderA - orderB;
}

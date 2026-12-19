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
  /** 시작 시각 HH:MM. 선택 입력. 여러 날 일정이면 시작일의 시각 (#697) */
  start_time: string | null;
  /** 끝 시각 HH:MM. start_time이 있을 때만. 여러 날 일정이면 끝 날의 시각 (#697) */
  end_time: string | null;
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

/** HH:MM(24시간) 형식 시각 문자열인지 */
export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * API 입력의 시각 두 칸 검증. 보내지 않은 칸은 통과하고, 보낸 칸은 null 또는 HH:MM이어야 한다.
 * 끝 시각만 있고 시작 시각을 비운 요청은 거부한다 (DB CHECK와 같은 규칙).
 */
export function validateScheduleTimes(body: {
  start_time?: unknown;
  end_time?: unknown;
}): string | null {
  for (const v of [body.start_time, body.end_time]) {
    if (v !== undefined && v !== null && !isValidTime(v)) return '시각 형식이 잘못됐어';
  }
  if (body.end_time != null && body.start_time === null)
    return '끝 시각은 시작 시각이 있을 때만 넣을 수 있어';
  return null;
}

/**
 * 카드 제목 앞에 붙일 시각. 하루 일정만 대상이고 여러 날 일정은 날짜 범위에 함께 쓴다.
 * 끝 시각이 있으면 '14:00-15:30', 없으면 '14:00', 시각이 없으면 null.
 */
export function formatScheduleTime(
  s: Pick<ScheduleRow, 'date' | 'end_date' | 'start_time' | 'end_time'>,
): string | null {
  if (!s.start_time) return null;
  if (!!s.end_date && s.end_date !== s.date) return null;
  return s.end_time ? `${s.start_time}-${s.end_time}` : s.start_time;
}

/** 정렬에 쓰는 시작 시각. 여러 날 일정의 시각은 첫날 기준이라 날마다 정렬에는 쓰지 않는다. */
function sortTime(s: ScheduleRow): string | null {
  return isMultiDaySchedule(s) ? null : (s.start_time ?? null);
}

/**
 * 시각 기준 비교. 시각 있는 일정이 먼저이고 그 안에서는 시작 시각 오름차순.
 * 둘 다 시각이 없거나 같으면 0이라 다음 기준으로 넘어간다.
 */
export function compareByStartTime(a: ScheduleRow, b: ScheduleRow): number {
  const ta = sortTime(a);
  const tb = sortTime(b);
  if (ta && tb) return ta < tb ? -1 : ta > tb ? 1 : 0;
  if (ta) return -1;
  if (tb) return 1;
  return 0;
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

  // 4. 시각 있는 일정을 시작 시각 순으로 먼저 (#697)
  const timeDiff = compareByStartTime(a, b);
  if (timeDiff !== 0) return timeDiff;

  // 5. 같은 그룹 내에서 중요 일정 우선
  if (a.important !== b.important) return a.important ? -1 : 1;

  // 6. 상태순 (진행중 > 할일, 완료 > 취소)
  const statusDiff = compareByStatus(a, b);
  if (statusDiff !== 0) return statusDiff;

  // 7. 최상위 카테고리 sort_order
  const orderA = lookupA.sortOrder ?? 9999;
  const orderB = lookupB.sortOrder ?? 9999;
  return orderA - orderB;
}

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
  /** 반복 규칙에서 만든 회차면 규칙 id (#698). 일반 일정과 규칙이 지워진 회차는 null */
  recurrence_id?: number | null;
  /** 회차가 나온 규칙상 날짜. 회차를 다른 날로 옮겨도 그대로 둔다 */
  occurrence_date?: string | null;
  /** 사용자가 회차 내용을 따로 고쳤는지. true면 규칙을 바꿔도 이 회차는 그대로 둔다 */
  occurrence_touched?: boolean;
  created_at?: string;
}

// ─── 반복 규칙 (#698, #708) ──────────────────────────────

export type RecurrenceKind = 'daily' | 'weekdays' | 'weekly' | 'monthly';

export const RECURRENCE_KINDS: RecurrenceKind[] = ['daily', 'weekdays', 'weekly', 'monthly'];

export const RECURRENCE_KIND_LABELS: Record<RecurrenceKind, string> = {
  daily: '매일',
  weekdays: '평일',
  weekly: '매주',
  monthly: '매달',
};

export interface RecurrenceRow {
  id: number;
  title: string;
  category_id: number | null;
  memo: string | null;
  important: boolean;
  start_time: string | null;
  end_time: string | null;
  kind: RecurrenceKind;
  /** 0=일 ~ 6=토. weekly일 때만 값이 있다 */
  weekdays: number[] | null;
  /** 1~31. monthly일 때만 값이 있다 */
  month_day: number | null;
  start_date: string;
  /** 반복을 끝낸 규칙. 회차를 더 만들지 않는다 */
  paused: boolean;
}

export function isRecurrenceKind(value: unknown): value is RecurrenceKind {
  return typeof value === 'string' && (RECURRENCE_KINDS as string[]).includes(value);
}

export const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/** 규칙을 사람이 읽는 글자로. '매일', '평일', '매주 월·수·금', '매달 29일' */
export function formatRecurrence(
  r: Pick<RecurrenceRow, 'kind' | 'weekdays' | 'month_day'>,
): string {
  if (r.kind === 'weekly') {
    const days = [...(r.weekdays ?? [])].sort((a, b) => a - b);
    return `매주 ${days.map((d) => WEEKDAY_LABELS[d] ?? '').join('·')}`;
  }
  if (r.kind === 'monthly') return `매달 ${r.month_day ?? ''}일`;
  return RECURRENCE_KIND_LABELS[r.kind];
}

/**
 * 규칙 종류와 요일·날짜 조합 검증. DB CHECK와 같은 조건을 API에서 먼저 막아 반말 오류로 돌려준다.
 * weekly면 weekdays가 0~6 정수 1개 이상, monthly면 month_day가 1~31 정수여야 한다.
 */
export function validateRecurrencePattern(body: {
  kind?: unknown;
  weekdays?: unknown;
  month_day?: unknown;
}): string | null {
  if (!isRecurrenceKind(body.kind)) return '반복 종류가 잘못됐어';
  if (body.kind === 'weekly') {
    const w = body.weekdays;
    if (
      !Array.isArray(w) ||
      w.length === 0 ||
      w.some((d) => !Number.isInteger(d) || (d as number) < 0 || (d as number) > 6)
    )
      return '매주 반복은 요일을 하나 이상 골라줘';
  }
  if (body.kind === 'monthly') {
    const m = body.month_day;
    if (!Number.isInteger(m) || (m as number) < 1 || (m as number) > 31)
      return '매달 반복 날짜가 잘못됐어';
  }
  return null;
}

/** 종류에 맞지 않는 요일·날짜 값을 비워 DB CHECK에 맞춘다 */
export function normalizeRecurrencePattern(body: {
  kind: RecurrenceKind;
  weekdays?: unknown;
  month_day?: unknown;
}): { kind: RecurrenceKind; weekdays: number[] | null; month_day: number | null } {
  return {
    kind: body.kind,
    weekdays:
      body.kind === 'weekly' ? [...new Set(body.weekdays as number[])].sort((a, b) => a - b) : null,
    month_day: body.kind === 'monthly' ? (body.month_day as number) : null,
  };
}

/** 규칙의 종류·요일·매달 날짜. 폼에서 만들고 고치는 단위 */
export type RecurrencePattern = Pick<RecurrenceRow, 'kind' | 'weekdays' | 'month_day'>;

/** 회차 수정 범위. one=이 일정만, all=앞으로 모든 반복 */
export type RecurrenceScope = 'one' | 'all';

export interface OccurrenceSubmit {
  data: Partial<ScheduleRow>;
  scope: RecurrenceScope | null;
  pattern: RecurrencePattern | null;
}

/** 회차에서 이 일정만/앞으로 모든 반복을 물어야 하는 내용 열이 바뀌었는지 */
export function isOccurrenceContentChanged(s: ScheduleRow, data: Partial<ScheduleRow>): boolean {
  return (
    data.title !== s.title ||
    (data.category_id ?? null) !== (s.category_id ?? null) ||
    (data.start_time ?? null) !== (s.start_time ?? null) ||
    (data.end_time ?? null) !== (s.end_time ?? null) ||
    (data.memo ?? null) !== (s.memo ?? null) ||
    !!data.important !== !!s.important
  );
}

/** 종류에 맞는 값만 비교한다. 요일은 순서와 중복을 무시한다 */
export function isSamePattern(a: RecurrencePattern, b: RecurrencePattern): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'weekly') {
    const x = [...new Set(a.weekdays ?? [])].sort((p, q) => p - q).join(',');
    const y = [...new Set(b.weekdays ?? [])].sort((p, q) => p - q).join(',');
    return x === y;
  }
  if (a.kind === 'monthly') return a.month_day === b.month_day;
  return true;
}

/** 마지막 글자 받침에 맞는 조사 '로'/'으로'. ㄹ 받침과 받침 없는 글자는 '로' */
export function withRo(word: string): string {
  const last = word.charCodeAt(word.length - 1);
  if (Number.isNaN(last)) return word;
  if (last >= 0xac00 && last <= 0xd7a3) {
    const jong = (last - 0xac00) % 28;
    return `${word}${jong === 0 || jong === 8 ? '로' : '으로'}`;
  }
  // 숫자로 끝나면 읽는 소리로 고른다. 1·3·6·7·8·0은 받침이 있고 1·7·8은 ㄹ 받침
  const ch = word[word.length - 1];
  return `${word}${'360'.includes(ch) ? '으로' : '로'}`;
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

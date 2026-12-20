import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { CategoryRow, CategoryType } from '@/lib/types';
import { isValidStatus, type ScheduleRow, type ScheduleStatus } from '@/features/schedule/lib/types';
import { isISODate, isPositiveId } from '@/lib/validation';

// ─── 밀린 일 (#711) ──────────────────────────────────────
// 밀린 일 = 할 일(task) 타입 + 상태 todo + 끝난 날(end_date, 없으면 date)이 오늘보다 앞.
// 봇 countOverdueTasks(src/shared/life/queries-schedule.ts)와 웹 queryOverdueSchedules가
// 같은 정의를 쓴다. 정의를 바꾸면 세 곳을 함께 고친다.

/** 이 횟수 이상 뒤로 미룬 일에 표시를 단다 */
export const POSTPONE_MARK_THRESHOLD = 3;

/** 밀린 일 API가 돌려주는 행. 뒤로 미룬 횟수가 붙어 있다 */
export interface OverdueRow extends ScheduleRow {
  postpone_count: number;
}

/** 일정의 카테고리 타입. 하위 카테고리에 타입이 없으면 상위를 따르고, 카테고리가 없으면 task */
export function resolveCategoryType(
  categoryId: number | null,
  categories: CategoryRow[],
): CategoryType {
  if (categoryId == null) return 'task';
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat) return 'task';
  if (cat.type) return cat.type;
  const parent = cat.parent_id != null ? categories.find((c) => c.id === cat.parent_id) : null;
  return parent?.type ?? 'task';
}

/** 일정이 밀린 일인지. today는 KST 오늘(YYYY-MM-DD) */
export function isOverdueSchedule(
  s: Pick<ScheduleRow, 'status' | 'date' | 'end_date'>,
  categoryType: CategoryType,
  today: string,
): boolean {
  if (categoryType !== 'task' || s.status !== 'todo' || !s.date) return false;
  return (s.end_date ?? s.date) < today;
}

/** 패널 한 줄. 같은 반복 규칙의 밀린 회차는 마지막 회차 한 줄로 묶는다 */
export interface OverdueItem {
  /** 반복 회차면 r<규칙 id>, 아니면 s<일정 id> */
  key: string;
  /** 보여 주고 옮길 행. 반복이면 가장 늦은 회차 */
  latest: OverdueRow;
  /** 함께 취소할 앞 회차. 반복이 아니면 빈 배열 */
  older: OverdueRow[];
  /** 묶인 행 가운데 가장 많이 미룬 횟수 */
  postponeCount: number;
}

const endOf = (s: Pick<ScheduleRow, 'date' | 'end_date'>): string => s.end_date ?? s.date ?? '';

/** 밀린 행을 패널 줄로 묶고 오래된 순(끝난 날이 이른 순)으로 정렬한다 */
export function groupOverdue(rows: OverdueRow[]): OverdueItem[] {
  const groups = new Map<string, OverdueRow[]>();
  for (const row of rows) {
    const key = row.recurrence_id != null ? `r${row.recurrence_id}` : `s${row.id}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const items: OverdueItem[] = [];
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => endOf(a).localeCompare(endOf(b)) || a.id - b.id);
    const latest = sorted[sorted.length - 1];
    items.push({
      key,
      latest,
      older: sorted.slice(0, -1),
      postponeCount: Math.max(...list.map((r) => r.postpone_count ?? 0)),
    });
  }
  return items.sort(
    (a, b) => endOf(a.latest).localeCompare(endOf(b.latest)) || a.latest.id - b.latest.id,
  );
}

/** 오늘에서 끝난 날까지 지난 날수 */
export function daysOverdue(s: Pick<ScheduleRow, 'date' | 'end_date'>, today: string): number {
  const end = endOf(s);
  if (!end) return 0;
  return differenceInCalendarDays(parseISO(today), parseISO(end));
}

// ─── 일괄 적용 ───────────────────────────────────────────

export type OverdueAction =
  | { kind: 'date'; date: string }
  | { kind: 'backlog' }
  | { kind: 'cancel' };

/** 일괄 변경 API에 보내는 한 행. 보낸 세 칸을 그대로 덮어쓴다 */
export interface BulkScheduleUpdate {
  id: number;
  date: string | null;
  end_date: string | null;
  status: ScheduleStatus;
}

const snapshot = (r: OverdueRow): BulkScheduleUpdate => ({
  id: r.id,
  date: r.date,
  end_date: r.end_date,
  status: r.status as ScheduleStatus,
});

/** 시작을 target으로 옮기고 여러 날 일정이면 기간 길이를 유지한다 */
function moveStart(r: OverdueRow, target: string): Pick<BulkScheduleUpdate, 'date' | 'end_date'> {
  if (!r.date || !r.end_date || r.end_date <= r.date) return { date: target, end_date: null };
  const span = differenceInCalendarDays(parseISO(r.end_date), parseISO(r.date));
  return { date: target, end_date: format(addDays(parseISO(target), span), 'yyyy-MM-dd') };
}

/**
 * 고른 줄에 동작을 적용할 변경 목록과 되돌릴 목록을 만든다.
 * 날짜·백로그는 마지막 회차만 옮기고 앞 회차는 취소한다. 취소는 묶인 회차를 모두 취소한다.
 */
export function buildOverdueUpdates(
  items: OverdueItem[],
  action: OverdueAction,
): { updates: BulkScheduleUpdate[]; undo: BulkScheduleUpdate[] } {
  const updates: BulkScheduleUpdate[] = [];
  const undo: BulkScheduleUpdate[] = [];
  for (const item of items) {
    const { latest } = item;
    if (action.kind === 'cancel') {
      updates.push({ ...snapshot(latest), status: 'cancelled' });
    } else if (action.kind === 'backlog') {
      updates.push({ id: latest.id, date: null, end_date: null, status: 'todo' });
    } else {
      updates.push({ id: latest.id, ...moveStart(latest, action.date), status: 'todo' });
    }
    undo.push(snapshot(latest));
    for (const r of item.older) {
      updates.push({ ...snapshot(r), status: 'cancelled' });
      undo.push(snapshot(r));
    }
  }
  return { updates, undo };
}

/** 동작 막대 위 안내에 쓸, 함께 취소되는 앞 회차 수 */
export function countOlderOccurrences(items: OverdueItem[]): number {
  return items.reduce((n, item) => n + item.older.length, 0);
}

/** 한 번에 바꿀 수 있는 일정 수 */
export const BULK_UPDATE_LIMIT = 200;

const isDateOrNull = (v: unknown): v is string | null =>
  v === null || (isISODate(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)));

/** 일괄 변경 요청 본문을 검증한다. 통과하면 updates, 아니면 error 문구 */
export function parseBulkUpdates(
  body: unknown,
): { updates: BulkScheduleUpdate[] } | { error: string } {
  const raw = (body as { updates?: unknown } | null)?.updates;
  if (!Array.isArray(raw) || raw.length === 0) return { error: '바꿀 일정이 없어' };
  if (raw.length > BULK_UPDATE_LIMIT) return { error: `한 번에 ${BULK_UPDATE_LIMIT}개까지만 바꿀 수 있어` };

  const seen = new Set<number>();
  const updates: BulkScheduleUpdate[] = [];
  for (const item of raw) {
    const u = item as Partial<Record<keyof BulkScheduleUpdate, unknown>> | null;
    if (!u || !isPositiveId(u.id) || seen.has(u.id)) return { error: '일정 id가 잘못됐어' };
    if (!isDateOrNull(u.date) || !isDateOrNull(u.end_date)) return { error: '날짜 형식이 잘못됐어' };
    if (u.end_date !== null && (u.date === null || u.end_date < u.date))
      return { error: '끝 날짜는 시작 날짜와 같거나 뒤여야 해' };
    if (!isValidStatus(u.status)) return { error: '유효하지 않은 상태값이야' };
    seen.add(u.id);
    updates.push({ id: u.id, date: u.date, end_date: u.end_date, status: u.status });
  }
  return { updates };
}

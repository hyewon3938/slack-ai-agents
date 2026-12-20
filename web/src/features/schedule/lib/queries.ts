import { query, queryOne } from '@/lib/db';
import type { RecurrenceKind, RecurrenceRow, ScheduleRow } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import type { BulkScheduleUpdate, OverdueRow } from '@/features/schedule/lib/overdue';

// ─── 일정 조회 ──────────────────────────────────────────

const SCHEDULE_SELECT = `s.id, s.title, s.date::text, s.end_date::text, s.status,
  s.category_id, s.memo, s.important,
  to_char(s.start_time, 'HH24:MI') AS start_time, to_char(s.end_time, 'HH24:MI') AS end_time,
  s.recurrence_id, s.occurrence_date::text, s.occurrence_touched`;

/** INSERT/UPDATE RETURNING 컬럼 (SCHEDULE_SELECT와 같은 모양, 별칭 없이 schedules 기준) */
const SCHEDULE_RETURNING = `id, title, date::text, end_date::text, status, category_id, memo, important,
  to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
  recurrence_id, occurrence_date::text, occurrence_touched`;

// 클라이언트에서 categories store와 join하므로 SELECT는 단순 FK만 반환.
// 정렬 보조용 최상위 카테고리 이름은 ORDER BY 단계에서만 사용.

/** 날짜 범위 일정 조회 (캘린더용) */
export const querySchedulesByRange = async (
  userId: number,
  from: string,
  to: string,
): Promise<ScheduleRow[]> =>
  (
    await query<ScheduleRow>(
      `SELECT ${SCHEDULE_SELECT}
       FROM schedules s
       LEFT JOIN categories c ON c.id = s.category_id
       LEFT JOIN categories p ON p.id = c.parent_id
       WHERE s.user_id = $1 AND ((s.date >= $2 AND s.date <= $3) OR (s.date <= $3 AND s.end_date >= $2))
       ORDER BY s.date NULLS LAST,
         CASE s.status WHEN 'in-progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'done' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END,
         COALESCE(p.name, c.name) NULLS LAST,
         c.name NULLS LAST,
         s.title`,
      [userId, from, to],
    )
  ).rows;

/** 백로그 조회 (날짜 미지정) */
export const queryBacklogSchedules = async (userId: number): Promise<ScheduleRow[]> =>
  (
    await query<ScheduleRow>(
      `SELECT ${SCHEDULE_SELECT}
       FROM schedules s
       LEFT JOIN categories c ON c.id = s.category_id
       LEFT JOIN categories p ON p.id = c.parent_id
       WHERE s.user_id = $1 AND s.date IS NULL
       ORDER BY
         CASE s.status WHEN 'in-progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'done' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END,
         COALESCE(p.name, c.name) NULLS LAST,
         c.name NULLS LAST,
         s.important DESC, s.title`,
      [userId],
    )
  ).rows;

/**
 * 밀린 일 조회 (#711). 봇 countOverdueTasks와 같은 정의다:
 * 할 일(task) 타입 + 상태 todo + 끝난 날(end_date, 없으면 date)이 오늘보다 앞.
 * postpone_count는 schedule_changes의 날짜 변경 가운데 뒤로 미룬 횟수. 백로그 이동은 세지 않는다.
 */
export const queryOverdueSchedules = async (
  userId: number,
  today: string,
): Promise<OverdueRow[]> =>
  (
    await query<OverdueRow>(
      `SELECT ${SCHEDULE_SELECT},
         (SELECT COUNT(*)::int FROM schedule_changes sc
           WHERE sc.schedule_id = s.id AND sc.user_id = s.user_id
             AND sc.change_type = 'date_changed'
             AND sc.before_value->>'date' IS NOT NULL AND sc.after_value->>'date' IS NOT NULL
             AND (sc.after_value->>'date')::date > (sc.before_value->>'date')::date) AS postpone_count
       FROM schedules s
       LEFT JOIN categories c ON c.id = s.category_id
       LEFT JOIN categories p ON p.id = c.parent_id
       WHERE s.user_id = $1 AND s.status = 'todo' AND s.date IS NOT NULL
         AND COALESCE(s.end_date, s.date) < $2
         AND COALESCE(c.type, p.type, 'task') = 'task'
       ORDER BY COALESCE(s.end_date, s.date), s.id`,
      [userId, today],
    )
  ).rows;

/** 단건 조회 (userId로 소유권 확인) */
export const queryScheduleById = async (userId: number, id: number): Promise<ScheduleRow | null> =>
  queryOne<ScheduleRow>(
    `SELECT ${SCHEDULE_SELECT}
     FROM schedules s
     WHERE s.user_id = $1 AND s.id = $2`,
    [userId, id],
  );

// ─── 일정 변경 ──────────────────────────────────────────

export const createSchedule = async (
  userId: number,
  data: {
    title: string;
    date?: string | null;
    end_date?: string | null;
    status?: string;
    category_id?: number | null;
    memo?: string | null;
    important?: boolean;
    start_time?: string | null;
    end_time?: string | null;
  },
): Promise<ScheduleRow> => {
  const result = await query<ScheduleRow>(
    `INSERT INTO schedules (user_id, title, date, end_date, status, category_id, memo, important, start_time, end_time)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING ${SCHEDULE_RETURNING}`,
    [
      userId,
      data.title,
      data.date ?? null,
      data.end_date ?? null,
      data.status ?? 'todo',
      data.category_id ?? null,
      data.memo ?? null,
      data.important ?? false,
      data.start_time ?? null,
      data.end_time ?? null,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error('createSchedule: INSERT returned no rows');
  return row;
};

const SCHEDULE_COLUMNS = new Set([
  'title',
  'date',
  'end_date',
  'status',
  'category_id',
  'memo',
  'important',
  'start_time',
  'end_time',
]);

export const updateSchedule = async (
  userId: number,
  id: number,
  data: Partial<{
    title: string;
    date: string | null;
    end_date: string | null;
    status: string;
    category_id: number | null;
    memo: string | null;
    important: boolean;
    start_time: string | null;
    end_time: string | null;
  }>,
): Promise<ScheduleRow | null> => {
  const fields: string[] = [];
  const values: unknown[] = [userId];
  let idx = 2;

  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && SCHEDULE_COLUMNS.has(key)) {
      fields.push(`${key} = $${idx}`);
      values.push(value);
      idx++;
    }
  }

  if (fields.length === 0) return queryScheduleById(userId, id);

  values.push(id);
  // date 변경 audit(schedule_changes) 기록 주체는 DB 트리거 — 앱 코드는 기록하지 않음
  // (전 경로 단일 계기, #572 ADR-0054).
  const result = await query<ScheduleRow>(
    `UPDATE schedules SET ${fields.join(', ')} WHERE user_id = $1 AND id = $${idx}
     RETURNING ${SCHEDULE_RETURNING}`,
    values,
  );
  return result.rows[0] ?? null;
};

/**
 * 여러 일정의 날짜·상태를 한 문장으로 바꾼다 (#711 밀린 일 일괄 적용과 되돌리기).
 * 다른 사용자의 id는 WHERE에서 걸러져 바뀌지 않는다. 바뀐 id 목록을 돌려준다.
 * 날짜 변경 기록은 DB 트리거가 남긴다 (ADR-0054).
 */
export const bulkUpdateSchedules = async (
  userId: number,
  updates: BulkScheduleUpdate[],
): Promise<number[]> =>
  (
    await query<{ id: number }>(
      `UPDATE schedules s
       SET date = v.date, end_date = v.end_date, status = v.status
       FROM jsonb_to_recordset($2::jsonb) AS v(id int, date date, end_date date, status text)
       WHERE s.user_id = $1 AND s.id = v.id
       RETURNING s.id`,
      [userId, JSON.stringify(updates)],
    )
  ).rows.map((r) => r.id);

export const deleteSchedule = async (userId: number, id: number): Promise<boolean> => {
  const result = await query('DELETE FROM schedules WHERE user_id = $1 AND id = $2', [userId, id]);
  return result.rowCount !== null && result.rowCount > 0;
};

/**
 * 삭제 tombstone 사유 enrichment (#590, ADR-0060).
 * 행 생성은 DB 트리거 단일 계기(ADR-0054) — 앱은 삭제 직후 사유 필드만 fill-NULL-only로 1회 채운다.
 * 같은 일정이 복구 후 재삭제될 수 있으므로 최신 tombstone만 대상.
 */
export const recordDeleteReason = async (
  userId: number,
  scheduleId: number,
  category: string,
  text: string | null,
): Promise<void> => {
  await query(
    `UPDATE schedule_changes
     SET delete_reason_category = $3, delete_reason_text = $4
     WHERE user_id = $1 AND schedule_id = $2 AND change_type = 'deleted'
       AND delete_reason_category IS NULL
       AND id = (SELECT MAX(id) FROM schedule_changes
                 WHERE user_id = $1 AND schedule_id = $2 AND change_type = 'deleted')`,
    [userId, scheduleId, category, text],
  );
};

// ─── 반복 규칙 (#698, #708) ──────────────────────────────
// 회차(schedules 행)는 DB 트리거가 규칙 INSERT·UPDATE 때 다시 맞춘다(ADR-0073).
// 앱은 규칙 행만 쓰고 회차를 직접 만들거나 지우지 않는다.

const RECURRENCE_RETURNING = `id, title, category_id, memo, important,
  to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
  kind, weekdays::int[] AS weekdays, month_day::int AS month_day, start_date::text, paused`;

/** 사용자의 반복 규칙 전체. 끝낸 규칙도 회차 표시와 다시 시작에 필요해서 함께 돌려준다 */
export const queryRecurrences = async (userId: number): Promise<RecurrenceRow[]> =>
  (
    await query<RecurrenceRow>(
      `SELECT ${RECURRENCE_RETURNING} FROM schedule_recurrences WHERE user_id = $1 ORDER BY id`,
      [userId],
    )
  ).rows;

export const queryRecurrenceById = async (
  userId: number,
  id: number,
): Promise<RecurrenceRow | null> =>
  queryOne<RecurrenceRow>(
    `SELECT ${RECURRENCE_RETURNING} FROM schedule_recurrences WHERE user_id = $1 AND id = $2`,
    [userId, id],
  );

export interface RecurrenceInput {
  title: string;
  category_id: number | null;
  memo: string | null;
  important: boolean;
  start_time: string | null;
  end_time: string | null;
  kind: RecurrenceKind;
  weekdays: number[] | null;
  month_day: number | null;
  start_date: string;
}

export const createRecurrence = async (
  userId: number,
  data: RecurrenceInput,
): Promise<RecurrenceRow> => {
  const result = await query<RecurrenceRow>(
    `INSERT INTO schedule_recurrences
       (user_id, title, category_id, memo, important, start_time, end_time,
        kind, weekdays, month_day, start_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::smallint[], $10, $11)
     RETURNING ${RECURRENCE_RETURNING}`,
    [
      userId,
      data.title,
      data.category_id,
      data.memo,
      data.important,
      data.start_time,
      data.end_time,
      data.kind,
      data.weekdays,
      data.month_day,
      data.start_date,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error('createRecurrence: INSERT returned no rows');
  return row;
};

/** 고칠 수 있는 열 → SET 절에서 값에 붙일 캐스트. start_date는 만든 뒤 바꾸지 않는다 */
const RECURRENCE_COLUMNS = new Map<string, string>([
  ['title', ''],
  ['category_id', ''],
  ['memo', ''],
  ['important', ''],
  ['start_time', ''],
  ['end_time', ''],
  ['kind', ''],
  ['weekdays', '::smallint[]'],
  ['month_day', ''],
  ['paused', ''],
]);

export type RecurrenceUpdate = Partial<Omit<RecurrenceInput, 'start_date'> & { paused: boolean }>;

export const updateRecurrence = async (
  userId: number,
  id: number,
  data: RecurrenceUpdate,
): Promise<RecurrenceRow | null> => {
  const fields: string[] = [];
  const values: unknown[] = [userId];
  let idx = 2;

  for (const [key, value] of Object.entries(data)) {
    const cast = RECURRENCE_COLUMNS.get(key);
    if (value !== undefined && cast !== undefined) {
      fields.push(`${key} = $${idx}${cast}`);
      values.push(value);
      idx++;
    }
  }

  if (fields.length === 0) return queryRecurrenceById(userId, id);

  values.push(id);
  const result = await query<RecurrenceRow>(
    `UPDATE schedule_recurrences SET ${fields.join(', ')} WHERE user_id = $1 AND id = $${idx}
     RETURNING ${RECURRENCE_RETURNING}`,
    values,
  );
  return result.rows[0] ?? null;
};

// ─── 카테고리 ──────────────────────────────────────────

/**
 * 카테고리 조회 컬럼. type이 비어 있으면 최상위는 'task'로 채우고,
 * 하위는 NULL 그대로 돌려줘 화면에서 상위 type을 따르게 한다 (lookupCategory).
 */
const CATEGORY_RETURN_COLUMNS =
  "id, name, color, CASE WHEN parent_id IS NULL THEN COALESCE(type, 'task') ELSE type END AS type, sort_order, parent_id";

export const queryCategories = async (userId: number): Promise<CategoryRow[]> =>
  (
    await query<CategoryRow>(
      `SELECT ${CATEGORY_RETURN_COLUMNS} FROM categories WHERE user_id = $1 ORDER BY parent_id NULLS FIRST, sort_order, name`,
      [userId],
    )
  ).rows;

export const createCategory = async (
  userId: number,
  data: {
    name: string;
    color?: string;
    type?: string;
    parent_id?: number | null;
  },
): Promise<CategoryRow> => {
  const parentId = data.parent_id ?? null;
  const maxOrder = await queryOne<{ max: number }>(
    parentId
      ? 'SELECT COALESCE(MAX(sort_order), 0) as max FROM categories WHERE user_id = $1 AND parent_id = $2'
      : 'SELECT COALESCE(MAX(sort_order), 0) as max FROM categories WHERE user_id = $1 AND parent_id IS NULL',
    parentId ? [userId, parentId] : [userId],
  );
  const result = await query<CategoryRow>(
    `INSERT INTO categories (user_id, name, color, type, sort_order, parent_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${CATEGORY_RETURN_COLUMNS}`,
    [
      userId,
      data.name,
      data.color ?? 'gray',
      // 하위는 유형을 따로 주지 않으면 NULL로 두어 상위 유형을 따른다
      data.type ?? (parentId ? null : 'task'),
      (maxOrder?.max ?? 0) + 1,
      parentId,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error('createCategory: INSERT returned no rows');
  return row;
};

const CATEGORY_COLUMNS = new Set(['name', 'color', 'type', 'sort_order']);

export const updateCategory = async (
  userId: number,
  id: number,
  data: Partial<{ name: string; color: string; type: string; sort_order: number }>,
): Promise<CategoryRow | null> => {
  const fields: string[] = [];
  const values: unknown[] = [userId];
  let idx = 2;

  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && CATEGORY_COLUMNS.has(key)) {
      fields.push(`${key} = $${idx}`);
      values.push(value);
      idx++;
    }
  }

  if (fields.length === 0) return null;

  values.push(id);
  const result = await query<CategoryRow>(
    `UPDATE categories SET ${fields.join(', ')} WHERE user_id = $1 AND id = $${idx}
     RETURNING ${CATEGORY_RETURN_COLUMNS}`,
    values,
  );
  return result.rows[0] ?? null;
};

/**
 * 카테고리를 지우면 하위 카테고리도 함께 지워지는데(parent_id CASCADE), 일정과 반복 규칙의
 * category_id는 RESTRICT라 하나라도 쓰고 있으면 삭제가 실패한다. 삭제 전에 쓰는 수를 세어
 * 화면에 이유를 알려 주려고 쓴다. 끝낸 반복 규칙도 센다.
 */
export const queryCategoryUsage = async (
  userId: number,
  id: number,
): Promise<{ schedules: number; recurrences: number }> => {
  const row = await queryOne<{ schedules: number; recurrences: number }>(
    `WITH ids AS (
       SELECT id FROM categories WHERE user_id = $1 AND (id = $2 OR parent_id = $2)
     )
     SELECT
       (SELECT COUNT(*) FROM schedules WHERE category_id IN (SELECT id FROM ids))::int AS schedules,
       (SELECT COUNT(*) FROM schedule_recurrences WHERE category_id IN (SELECT id FROM ids))::int AS recurrences`,
    [userId, id],
  );
  return { schedules: row?.schedules ?? 0, recurrences: row?.recurrences ?? 0 };
};

export const deleteCategory = async (userId: number, id: number): Promise<boolean> => {
  const result = await query('DELETE FROM categories WHERE user_id = $1 AND id = $2', [userId, id]);
  return result.rowCount !== null && result.rowCount > 0;
};

/** 카테고리 순서 일괄 업데이트 */
export const reorderCategories = async (
  userId: number,
  orders: { id: number; sort_order: number }[],
): Promise<void> => {
  if (orders.length === 0) return;
  const ids = orders.map((o) => o.id);
  const sortOrders = orders.map((o) => o.sort_order);
  await query(
    `UPDATE categories AS c
     SET sort_order = u.sort_order
     FROM UNNEST($1::int[], $2::int[]) AS u(id, sort_order)
     WHERE c.user_id = $3 AND c.id = u.id`,
    [ids, sortOrders, userId],
  );
};

/** category_id가 해당 user의 categories에 존재하는지 검증 (cross-user FK 차단) */
export const validateCategoryOwnership = async (
  userId: number,
  categoryId: number,
): Promise<boolean> => {
  const row = await queryOne<{ id: number }>(
    'SELECT id FROM categories WHERE user_id = $1 AND id = $2',
    [userId, categoryId],
  );
  return row !== null;
};

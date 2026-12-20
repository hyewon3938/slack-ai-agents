import { describe, it, expect } from 'vitest';
import type { CategoryRow } from '@/lib/types';
import {
  BULK_UPDATE_LIMIT,
  buildOverdueUpdates,
  countOlderOccurrences,
  daysOverdue,
  groupOverdue,
  isOverdueSchedule,
  parseBulkUpdates,
  resolveCategoryType,
  type OverdueRow,
} from '../overdue';

// ─── 합성 픽스처 (실제 개인 데이터 아님) ───────────────────────────────

const TODAY = '2026-03-10';

function row(partial: Partial<OverdueRow> & { id: number }): OverdueRow {
  return {
    title: `일정 ${partial.id}`,
    date: '2026-03-05',
    end_date: null,
    status: 'todo',
    category_id: null,
    memo: null,
    important: false,
    start_time: null,
    end_time: null,
    recurrence_id: null,
    occurrence_date: null,
    postpone_count: 0,
    ...partial,
  };
}

const categories: CategoryRow[] = [
  { id: 1, name: '일', color: 'blue', type: 'task', sort_order: 0, parent_id: null },
  { id: 2, name: '약속', color: 'pink', type: 'event', sort_order: 1, parent_id: null },
  { id: 3, name: '모임', color: 'pink', type: null, sort_order: 0, parent_id: 2 },
  { id: 4, name: '할 일로 바꾼 모임', color: 'pink', type: 'task', sort_order: 1, parent_id: 2 },
];

describe('resolveCategoryType', () => {
  it('카테고리가 없으면 task', () => {
    expect(resolveCategoryType(null, categories)).toBe('task');
    expect(resolveCategoryType(99, categories)).toBe('task');
  });
  it('하위에 타입이 없으면 상위를 따르고, 있으면 하위를 쓴다', () => {
    expect(resolveCategoryType(3, categories)).toBe('event');
    expect(resolveCategoryType(4, categories)).toBe('task');
    expect(resolveCategoryType(1, categories)).toBe('task');
  });
});

describe('isOverdueSchedule', () => {
  it('지난 할 일만 밀린 일이다', () => {
    expect(isOverdueSchedule(row({ id: 1 }), 'task', TODAY)).toBe(true);
    expect(isOverdueSchedule(row({ id: 1, date: TODAY }), 'task', TODAY)).toBe(false);
    expect(isOverdueSchedule(row({ id: 1, date: null }), 'task', TODAY)).toBe(false);
  });
  it('event 타입과 todo가 아닌 상태는 빼고 본다', () => {
    expect(isOverdueSchedule(row({ id: 1 }), 'event', TODAY)).toBe(false);
    for (const status of ['in-progress', 'done', 'cancelled']) {
      expect(isOverdueSchedule(row({ id: 1, status }), 'task', TODAY)).toBe(false);
    }
  });
  it('여러 날 일정은 끝난 날로 판정한다', () => {
    expect(
      isOverdueSchedule(row({ id: 1, date: '2026-03-08', end_date: TODAY }), 'task', TODAY),
    ).toBe(false);
    expect(
      isOverdueSchedule(row({ id: 1, date: '2026-03-07', end_date: '2026-03-09' }), 'task', TODAY),
    ).toBe(true);
  });
});

describe('groupOverdue', () => {
  it('같은 반복 규칙의 회차를 마지막 회차 한 줄로 묶는다', () => {
    const items = groupOverdue([
      row({ id: 10, recurrence_id: 7, date: '2026-03-08' }),
      row({ id: 11, recurrence_id: 7, date: '2026-03-09', postpone_count: 1 }),
      row({ id: 9, recurrence_id: 7, date: '2026-03-07', postpone_count: 4 }),
      row({ id: 20, date: '2026-03-01' }),
    ]);
    expect(items.map((i) => i.key)).toEqual(['s20', 'r7']);
    const rec = items[1];
    expect(rec.latest.id).toBe(11);
    expect(rec.older.map((r) => r.id)).toEqual([9, 10]);
    expect(rec.postponeCount).toBe(4);
    expect(countOlderOccurrences(items)).toBe(2);
  });
  it('오래된 순은 끝난 날 기준이다', () => {
    const items = groupOverdue([
      row({ id: 1, date: '2026-03-02', end_date: '2026-03-08' }),
      row({ id: 2, date: '2026-03-05' }),
    ]);
    expect(items.map((i) => i.latest.id)).toEqual([2, 1]);
  });
});

describe('daysOverdue', () => {
  it('끝난 날부터 센다', () => {
    expect(daysOverdue({ date: '2026-03-05', end_date: null }, TODAY)).toBe(5);
    expect(daysOverdue({ date: '2026-03-01', end_date: '2026-03-09' }, TODAY)).toBe(1);
  });
});

describe('buildOverdueUpdates', () => {
  const single = groupOverdue([row({ id: 1, date: '2026-03-05' })]);
  const multi = groupOverdue([row({ id: 2, date: '2026-03-03', end_date: '2026-03-05' })]);
  const recurring = groupOverdue([
    row({ id: 10, recurrence_id: 7, date: '2026-03-08' }),
    row({ id: 11, recurrence_id: 7, date: '2026-03-09' }),
  ]);

  it('날짜로 옮기면 한 날짜 일정은 날짜만 바꾼다', () => {
    const { updates, undo } = buildOverdueUpdates(single, { kind: 'date', date: TODAY });
    expect(updates).toEqual([{ id: 1, date: TODAY, end_date: null, status: 'todo' }]);
    expect(undo).toEqual([{ id: 1, date: '2026-03-05', end_date: null, status: 'todo' }]);
  });

  it('여러 날 일정은 기간 길이를 유지한다', () => {
    const { updates } = buildOverdueUpdates(multi, { kind: 'date', date: '2026-03-11' });
    expect(updates).toEqual([
      { id: 2, date: '2026-03-11', end_date: '2026-03-13', status: 'todo' },
    ]);
  });

  it('반복은 마지막 회차만 옮기고 앞 회차는 취소한다', () => {
    const { updates, undo } = buildOverdueUpdates(recurring, { kind: 'date', date: TODAY });
    expect(updates).toEqual([
      { id: 11, date: TODAY, end_date: null, status: 'todo' },
      { id: 10, date: '2026-03-08', end_date: null, status: 'cancelled' },
    ]);
    expect(undo).toEqual([
      { id: 11, date: '2026-03-09', end_date: null, status: 'todo' },
      { id: 10, date: '2026-03-08', end_date: null, status: 'todo' },
    ]);
  });

  it('백로그는 날짜를 비운다', () => {
    const { updates } = buildOverdueUpdates([...multi, ...recurring], { kind: 'backlog' });
    expect(updates).toEqual([
      { id: 2, date: null, end_date: null, status: 'todo' },
      { id: 11, date: null, end_date: null, status: 'todo' },
      { id: 10, date: '2026-03-08', end_date: null, status: 'cancelled' },
    ]);
  });

  it('취소는 날짜를 두고 묶인 회차를 모두 취소한다', () => {
    const { updates } = buildOverdueUpdates(recurring, { kind: 'cancel' });
    expect(updates).toEqual([
      { id: 11, date: '2026-03-09', end_date: null, status: 'cancelled' },
      { id: 10, date: '2026-03-08', end_date: null, status: 'cancelled' },
    ]);
  });
});

describe('parseBulkUpdates', () => {
  const ok = { id: 1, date: '2026-03-10', end_date: null, status: 'todo' };
  it('올바른 요청을 통과시킨다', () => {
    expect(parseBulkUpdates({ updates: [ok, { id: 2, date: null, end_date: null, status: 'cancelled' }] })).toEqual({
      updates: [ok, { id: 2, date: null, end_date: null, status: 'cancelled' }],
    });
  });
  it('비었거나 너무 많으면 거부한다', () => {
    expect(parseBulkUpdates({ updates: [] })).toHaveProperty('error');
    expect(parseBulkUpdates(null)).toHaveProperty('error');
    const many = Array.from({ length: BULK_UPDATE_LIMIT + 1 }, (_, i) => ({ ...ok, id: i + 1 }));
    expect(parseBulkUpdates({ updates: many })).toHaveProperty('error');
  });
  it('잘못된 id·날짜·상태와 중복 id를 거부한다', () => {
    for (const bad of [
      { ...ok, id: 0 },
      { ...ok, id: '1' },
      { ...ok, date: '2026-3-1' },
      { ...ok, date: '2026-02-31x' },
      { ...ok, date: undefined },
      { ...ok, end_date: '2026-03-09' },
      { ...ok, date: null, end_date: '2026-03-11' },
      { ...ok, status: 'deleted' },
    ]) {
      expect(parseBulkUpdates({ updates: [bad] })).toHaveProperty('error');
    }
    expect(parseBulkUpdates({ updates: [ok, ok] })).toHaveProperty('error');
  });
});

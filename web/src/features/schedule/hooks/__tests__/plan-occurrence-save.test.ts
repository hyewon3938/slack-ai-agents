import { describe, it, expect } from 'vitest';
import { planOccurrenceSave } from '../use-recurrence-actions';
import type { ScheduleRow } from '@/features/schedule/lib/types';

const TODAY = '2026-12-20';

const OCC = {
  id: 10,
  title: '운동',
  date: '2026-12-22',
  end_date: null,
  status: 'todo',
  category_id: 2,
  start_time: '07:00',
  end_time: null,
  memo: null,
  important: false,
  recurrence_id: 4,
  occurrence_date: '2026-12-22',
  occurrence_touched: false,
} as ScheduleRow;

const same = (patch: Partial<ScheduleRow> = {}): Partial<ScheduleRow> => ({ ...OCC, ...patch });

describe('planOccurrenceSave', () => {
  it('이 일정만 고치면 일정만 PATCH한다', () => {
    const plan = planOccurrenceSave(
      OCC,
      { data: same({ title: '산책' }), scope: 'one', pattern: null },
      TODAY,
    );
    expect(plan.schedule).toMatchObject({ title: '산책' });
    expect(plan.rule).toBeNull();
  });

  it('앞으로 모든 반복이면 바꾼 열만 규칙에 PATCH하고, 손대지 않은 오늘 이후 회차는 DB가 맞춘다', () => {
    const plan = planOccurrenceSave(
      OCC,
      { data: same({ title: '산책', memo: '가볍게' }), scope: 'all', pattern: null },
      TODAY,
    );
    expect(plan.schedule).toBeNull();
    expect(plan.rule).toEqual({ title: '산책', memo: '가볍게' });
  });

  it('이미 손댄 회차를 앞으로 모든 반복으로 고치면 일정도 PATCH하고, 그 회차만의 값은 규칙에 넣지 않는다', () => {
    // 이 회차만 09:00으로 옮겨 둔 상태에서 메모만 고친다
    const touched = { ...OCC, start_time: '09:00', occurrence_touched: true };
    const plan = planOccurrenceSave(
      touched,
      { data: { ...touched, memo: '가볍게' }, scope: 'all', pattern: null },
      TODAY,
    );
    expect(plan.schedule).not.toBeNull();
    expect(plan.rule).toEqual({ memo: '가볍게' });
  });

  it('시각은 시작과 끝 중 하나만 바뀌어도 둘 다 규칙에 보낸다', () => {
    const plan = planOccurrenceSave(
      OCC,
      { data: same({ end_time: '08:00' }), scope: 'all', pattern: null },
      TODAY,
    );
    expect(plan.rule).toEqual({ start_time: '07:00', end_time: '08:00' });
  });

  it('지난 날짜 회차를 앞으로 모든 반복으로 고치면 일정도 PATCH한다', () => {
    const past = { ...OCC, date: '2026-12-18', occurrence_date: '2026-12-18' };
    const plan = planOccurrenceSave(
      past,
      { data: { ...past, title: '산책' }, scope: 'all', pattern: null },
      TODAY,
    );
    expect(plan.schedule).not.toBeNull();
    expect(plan.rule).not.toBeNull();
  });

  it('날짜나 상태만 바뀌면 범위를 묻지 않고 일정만 PATCH한다', () => {
    const plan = planOccurrenceSave(
      OCC,
      { data: same({ status: 'done' }), scope: null, pattern: null },
      TODAY,
    );
    expect(plan.schedule).toMatchObject({ status: 'done' });
    expect(plan.rule).toBeNull();
  });

  it('규칙만 바꾸면 종류에 맞지 않는 값을 비워 규칙만 PATCH한다', () => {
    const plan = planOccurrenceSave(
      OCC,
      {
        data: same(),
        scope: null,
        pattern: { kind: 'monthly', weekdays: [1, 2], month_day: 29 },
      },
      TODAY,
    );
    expect(plan.schedule).toBeNull();
    expect(plan.rule).toEqual({ kind: 'monthly', weekdays: null, month_day: 29 });
  });

  it('아무것도 바뀌지 않으면 보낼 요청이 없다', () => {
    const plan = planOccurrenceSave(OCC, { data: same(), scope: null, pattern: null }, TODAY);
    expect(plan).toEqual({ schedule: null, rule: null });
  });
});

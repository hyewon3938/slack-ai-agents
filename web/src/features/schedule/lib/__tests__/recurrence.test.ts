import { describe, it, expect } from 'vitest';
import {
  formatRecurrence,
  isOccurrenceContentChanged,
  isSamePattern,
  withRo,
  type ScheduleRow,
} from '../types';

const BASE = {
  id: 1,
  title: '운동',
  category_id: 2,
  start_time: '07:00',
  end_time: null,
  memo: null,
  important: false,
} as ScheduleRow;

describe('formatRecurrence', () => {
  it('매주는 요일을 정렬해 가운뎃점으로 잇는다', () => {
    expect(formatRecurrence({ kind: 'weekly', weekdays: [5, 1, 3], month_day: null })).toBe(
      '매주 월·수·금',
    );
  });

  it('매달은 날짜를 쓴다', () => {
    expect(formatRecurrence({ kind: 'monthly', weekdays: null, month_day: 29 })).toBe('매달 29일');
  });

  it('매일과 평일은 종류 이름을 쓴다', () => {
    expect(formatRecurrence({ kind: 'daily', weekdays: null, month_day: null })).toBe('매일');
    expect(formatRecurrence({ kind: 'weekdays', weekdays: null, month_day: null })).toBe('평일');
  });
});

describe('isSamePattern', () => {
  it('요일 순서와 중복은 무시한다', () => {
    expect(
      isSamePattern(
        { kind: 'weekly', weekdays: [3, 1], month_day: null },
        { kind: 'weekly', weekdays: [1, 3, 3], month_day: null },
      ),
    ).toBe(true);
  });

  it('종류나 매달 날짜가 다르면 다르다', () => {
    expect(
      isSamePattern(
        { kind: 'daily', weekdays: null, month_day: null },
        { kind: 'weekdays', weekdays: null, month_day: null },
      ),
    ).toBe(false);
    expect(
      isSamePattern(
        { kind: 'monthly', weekdays: null, month_day: 29 },
        { kind: 'monthly', weekdays: null, month_day: 30 },
      ),
    ).toBe(false);
  });

  it('매일은 남은 값이 달라도 같다', () => {
    expect(
      isSamePattern(
        { kind: 'daily', weekdays: [1], month_day: null },
        { kind: 'daily', weekdays: null, month_day: 3 },
      ),
    ).toBe(true);
  });
});

describe('withRo', () => {
  it.each([
    ['매일', '매일로'],
    ['평일', '평일로'],
    ['매주 월·수', '매주 월·수로'],
    ['매주 화', '매주 화로'],
    ['매주 목', '매주 목으로'],
    ['매달 29일', '매달 29일로'],
    ['3', '3으로'],
    ['5', '5로'],
  ])('%s → %s', (word, expected) => {
    expect(withRo(word)).toBe(expected);
  });
});

describe('isOccurrenceContentChanged', () => {
  it('날짜와 상태만 바뀌면 내용은 그대로다', () => {
    expect(
      isOccurrenceContentChanged(BASE, { ...BASE, date: '2026-12-25', status: 'done' }),
    ).toBe(false);
  });

  it('null과 undefined는 같은 값으로 본다', () => {
    expect(isOccurrenceContentChanged(BASE, { ...BASE, memo: undefined, end_time: undefined })).toBe(
      false,
    );
  });

  it.each([
    ['제목', { title: '산책' }],
    ['카테고리', { category_id: 3 }],
    ['시작 시각', { start_time: '08:00' }],
    ['메모', { memo: '가볍게' }],
    ['중요 표시', { important: true }],
  ])('%s이 바뀌면 바뀐 것이다', (_label, patch) => {
    expect(isOccurrenceContentChanged(BASE, { ...BASE, ...patch })).toBe(true);
  });
});

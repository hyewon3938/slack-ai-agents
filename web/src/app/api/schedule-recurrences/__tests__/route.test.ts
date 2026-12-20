import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/features/schedule/lib/queries', () => ({
  createRecurrence: vi.fn(),
  queryRecurrences: vi.fn(),
  validateCategoryOwnership: vi.fn(),
}));

import { requireAuth } from '@/lib/auth';
import {
  createRecurrence,
  queryRecurrences,
  validateCategoryOwnership,
} from '@/features/schedule/lib/queries';
import type { RecurrenceRow } from '@/features/schedule/lib/types';
import { GET, POST } from '../route';
import { jsonRequest, rawRequest } from '@/app/api/__tests__/route-helpers';

const USER_ID = 7;
const PATH = '/api/schedule-recurrences';

const ROW = { id: 1, title: '월세', kind: 'monthly', month_day: 29 } as RecurrenceRow;

const VALID = {
  title: '월세',
  category_id: 2,
  kind: 'monthly',
  month_day: 29,
  start_date: '2026-12-29',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(USER_ID);
  vi.mocked(queryRecurrences).mockResolvedValue([ROW]);
  vi.mocked(createRecurrence).mockResolvedValue(ROW);
  vi.mocked(validateCategoryOwnership).mockResolvedValue(true);
});

describe('GET /api/schedule-recurrences', () => {
  it('로그인하지 않으면 401이다', async () => {
    vi.mocked(requireAuth).mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(queryRecurrences).not.toHaveBeenCalled();
  });

  it('사용자의 규칙 목록을 돌려준다', async () => {
    const res = await GET();
    expect(queryRecurrences).toHaveBeenCalledWith(USER_ID);
    expect(await res.json()).toEqual({ data: [ROW] });
  });
});

describe('POST /api/schedule-recurrences', () => {
  it('로그인하지 않으면 401이고 만들지 않는다', async () => {
    vi.mocked(requireAuth).mockResolvedValue(null);
    const res = await POST(jsonRequest('POST', PATH, VALID));
    expect(res.status).toBe(401);
    expect(createRecurrence).not.toHaveBeenCalled();
  });

  it.each([
    ['제목이 비면', { ...VALID, title: '  ' }],
    ['시작일 형식이 틀리면', { ...VALID, start_date: '2026/12/29' }],
    ['반복 종류가 없으면', { ...VALID, kind: 'yearly' }],
    ['매주인데 요일이 없으면', { ...VALID, kind: 'weekly', weekdays: [] }],
    ['매달인데 날짜가 범위 밖이면', { ...VALID, month_day: 32 }],
    ['끝 시각만 있으면', { ...VALID, end_time: '10:00' }],
    ['끝 시각이 시작 시각보다 앞서면', { ...VALID, start_time: '22:00', end_time: '02:00' }],
    ['카테고리 id가 정수가 아니면', { ...VALID, category_id: 'x' }],
  ])('%s 400이다', async (_label, body) => {
    const res = await POST(jsonRequest('POST', PATH, body));
    expect(res.status).toBe(400);
    expect(createRecurrence).not.toHaveBeenCalled();
  });

  it('남의 카테고리면 400이다', async () => {
    vi.mocked(validateCategoryOwnership).mockResolvedValue(false);
    const res = await POST(jsonRequest('POST', PATH, VALID));
    expect(res.status).toBe(400);
    expect(createRecurrence).not.toHaveBeenCalled();
  });

  it('종류에 맞지 않는 요일 값은 비워서 저장하고 201을 돌려준다', async () => {
    const res = await POST(
      jsonRequest('POST', PATH, { ...VALID, weekdays: [1, 2], memo: '  ', title: ' 월세 ' }),
    );
    expect(res.status).toBe(201);
    expect(createRecurrence).toHaveBeenCalledWith(USER_ID, {
      title: '월세',
      category_id: 2,
      memo: null,
      important: false,
      start_time: null,
      end_time: null,
      kind: 'monthly',
      weekdays: null,
      month_day: 29,
      start_date: '2026-12-29',
    });
  });

  it('JSON이 깨지면 500이다', async () => {
    const res = await POST(rawRequest('POST', PATH, '{'));
    expect(res.status).toBe(500);
  });
});

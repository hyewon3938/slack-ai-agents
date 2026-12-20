import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/features/schedule/lib/queries', () => ({
  queryRecurrenceById: vi.fn(),
  updateRecurrence: vi.fn(),
  validateCategoryOwnership: vi.fn(),
}));

import { requireAuth } from '@/lib/auth';
import {
  queryRecurrenceById,
  updateRecurrence,
  validateCategoryOwnership,
} from '@/features/schedule/lib/queries';
import type { RecurrenceRow } from '@/features/schedule/lib/types';
import { GET, PATCH } from '../route';
import { idParams, jsonRequest } from '@/app/api/__tests__/route-helpers';

const USER_ID = 7;
const PATH = '/api/schedule-recurrences/3';
const ROW = { id: 3, title: '운동', kind: 'daily' } as RecurrenceRow;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(USER_ID);
  vi.mocked(queryRecurrenceById).mockResolvedValue(ROW);
  vi.mocked(updateRecurrence).mockResolvedValue(ROW);
  vi.mocked(validateCategoryOwnership).mockResolvedValue(true);
});

describe('GET /api/schedule-recurrences/[id]', () => {
  it('로그인하지 않으면 401이다', async () => {
    vi.mocked(requireAuth).mockResolvedValue(null);
    const res = await GET(jsonRequest('GET', PATH), idParams('3'));
    expect(res.status).toBe(401);
  });

  it('없는 규칙이면 404다', async () => {
    vi.mocked(queryRecurrenceById).mockResolvedValue(null);
    const res = await GET(jsonRequest('GET', PATH), idParams('3'));
    expect(res.status).toBe(404);
  });

  it('경로 id가 잘못되면 400이다', async () => {
    const res = await GET(jsonRequest('GET', PATH), idParams('abc'));
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/schedule-recurrences/[id]', () => {
  it('로그인하지 않으면 401이고 고치지 않는다', async () => {
    vi.mocked(requireAuth).mockResolvedValue(null);
    const res = await PATCH(jsonRequest('PATCH', PATH, { paused: true }), idParams('3'));
    expect(res.status).toBe(401);
    expect(updateRecurrence).not.toHaveBeenCalled();
  });

  it('반복 끝내기는 paused만 바꾼다', async () => {
    const res = await PATCH(jsonRequest('PATCH', PATH, { paused: true }), idParams('3'));
    expect(res.status).toBe(200);
    expect(updateRecurrence).toHaveBeenCalledWith(USER_ID, 3, { paused: true });
  });

  it('규칙을 바꾸면 종류에 맞지 않는 값을 비운다', async () => {
    await PATCH(
      jsonRequest('PATCH', PATH, { kind: 'weekly', weekdays: [3, 1, 1], month_day: 5 }),
      idParams('3'),
    );
    expect(updateRecurrence).toHaveBeenCalledWith(USER_ID, 3, {
      kind: 'weekly',
      weekdays: [1, 3],
      month_day: null,
    });
  });

  it('시작 시각을 지우면 끝 시각도 지운다', async () => {
    await PATCH(jsonRequest('PATCH', PATH, { start_time: null }), idParams('3'));
    expect(updateRecurrence).toHaveBeenCalledWith(USER_ID, 3, {
      start_time: null,
      end_time: null,
    });
  });

  it.each([
    ['요일만 보내면', { weekdays: [1] }],
    ['제목을 비우면', { title: ' ' }],
    ['paused가 불린이 아니면', { paused: 'yes' }],
    ['끝 시각만 보내면', { end_time: '10:00' }],
    ['끝 시각이 시작 시각보다 앞서면', { start_time: '22:00', end_time: '02:00' }],
    ['중요 값이 불린이 아니면', { important: 1 }],
  ])('%s 400이다', async (_label, body) => {
    const res = await PATCH(jsonRequest('PATCH', PATH, body), idParams('3'));
    expect(res.status).toBe(400);
    expect(updateRecurrence).not.toHaveBeenCalled();
  });

  it('남의 카테고리로 바꾸면 400이다', async () => {
    vi.mocked(validateCategoryOwnership).mockResolvedValue(false);
    const res = await PATCH(jsonRequest('PATCH', PATH, { category_id: 9 }), idParams('3'));
    expect(res.status).toBe(400);
    expect(updateRecurrence).not.toHaveBeenCalled();
  });

  it('없는 규칙이면 404다', async () => {
    vi.mocked(updateRecurrence).mockResolvedValue(null);
    const res = await PATCH(jsonRequest('PATCH', PATH, { paused: false }), idParams('3'));
    expect(res.status).toBe(404);
  });
});

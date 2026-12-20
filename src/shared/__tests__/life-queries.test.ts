import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── pg 모듈 모킹 ──

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockEnd = vi.fn();

vi.mock('pg', () => {
  const MockPool = vi.fn(function (this: Record<string, unknown>) {
    this.query = mockQuery;
    this.connect = mockConnect;
    this.end = mockEnd;
  });
  return { default: { Pool: MockPool, types: { setTypeParser: vi.fn() } } };
});

// connectDB 후에야 query()가 동작하므로 먼저 연결
import { connectDB } from '../db.js';
import {
  shouldCreateToday,
  frequencyBadge,
  queryActiveTemplates,
  queryTodayRecords,
  queryExistingTemplateIds,
  queryLastRecordDate,
  createRecord,
  completeRecord,
} from '../life/queries-routine.js';
import {
  queryTodaySchedules,
  countOverdueTasks,
  updateScheduleStatus,
  postponeSchedule,
} from '../life/queries-schedule.js';
import { querySleepForHome } from '../life/queries-sleep.js';

const TEST_USER_ID = 1;

beforeEach(async () => {
  vi.clearAllMocks();
  mockConnect.mockResolvedValue({ release: vi.fn() });
  await connectDB('postgresql://test@localhost/test');
});

// ─── shouldCreateToday ─────────────────────────────────

interface FrequencyCase {
  name: string;
  frequency: string | null;
  lastDate: string | null;
  today: string;
  startDate: string | null;
  expected: boolean;
}

// 웹 ensureTodayRecords와 같은 케이스 표 — 봇·웹 빈도 판정이 어긋나면 한쪽 테스트가 깨진다
const FREQUENCY_CASES = (
  JSON.parse(
    readFileSync(new URL('./fixtures/routine-frequency-cases.json', import.meta.url), 'utf8'),
  ) as { cases: FrequencyCase[] }
).cases;

describe('shouldCreateToday — 웹과 공용 케이스 표', () => {
  it.each(FREQUENCY_CASES)('$name', ({ frequency, lastDate, today, startDate, expected }) => {
    expect(shouldCreateToday(frequency, lastDate, today, startDate)).toBe(expected);
  });
});

describe('shouldCreateToday', () => {
  it('매일은 항상 true', () => {
    expect(shouldCreateToday('매일', '2026-03-07', '2026-03-08')).toBe(true);
    expect(shouldCreateToday('매일', null, '2026-03-08')).toBe(true);
  });

  it('lastDate가 null이면 항상 true', () => {
    expect(shouldCreateToday('격일', null, '2026-03-08')).toBe(true);
    expect(shouldCreateToday('주1회', null, '2026-03-08')).toBe(true);
  });

  it('격일: 2일 이상 경과 시 true', () => {
    expect(shouldCreateToday('격일', '2026-03-06', '2026-03-08')).toBe(true);
    expect(shouldCreateToday('격일', '2026-03-07', '2026-03-08')).toBe(false);
  });

  it('3일마다: 3일 이상 경과 시 true', () => {
    expect(shouldCreateToday('3일마다', '2026-03-05', '2026-03-08')).toBe(true);
    expect(shouldCreateToday('3일마다', '2026-03-06', '2026-03-08')).toBe(false);
  });

  it('주1회: 7일 이상 경과 시 true', () => {
    expect(shouldCreateToday('주1회', '2026-03-01', '2026-03-08')).toBe(true);
    expect(shouldCreateToday('주1회', '2026-03-03', '2026-03-08')).toBe(false);
  });

  it('4일마다: 4일 이상 경과 시 true', () => {
    expect(shouldCreateToday('4일마다', '2026-03-04', '2026-03-08')).toBe(true);
    expect(shouldCreateToday('4일마다', '2026-03-05', '2026-03-08')).toBe(false);
  });

  it('알 수 없는 빈도는 매일로 보지 않고 false', () => {
    expect(shouldCreateToday('unknown', '2026-03-07', '2026-03-08')).toBe(false);
    expect(shouldCreateToday('unknown', null, '2026-03-08', '2026-03-01')).toBe(false);
  });

  it('시작일이 미래면 빈도와 무관하게 false', () => {
    expect(shouldCreateToday('매일', null, '2026-03-08', '2026-03-09')).toBe(false);
    expect(shouldCreateToday('격일', null, '2026-03-08', '2026-03-09')).toBe(false);
    expect(shouldCreateToday('주1회', null, '2026-03-08', '2026-03-09')).toBe(false);
    expect(shouldCreateToday('3일마다', null, '2026-03-08', '2026-03-09')).toBe(false);
  });

  it('시작일이 오늘이면 매일은 true', () => {
    expect(shouldCreateToday('매일', null, '2026-03-08', '2026-03-08')).toBe(true);
  });
});

// ─── frequencyBadge ────────────────────────────────────

describe('frequencyBadge', () => {
  it('매일이면 빈 문자열', () => {
    expect(frequencyBadge('매일')).toBe('');
  });

  it('빈도 없음이면 빈 문자열', () => {
    expect(frequencyBadge(null)).toBe('');
  });

  it('격일이면 배지 반환', () => {
    expect(frequencyBadge('격일')).toContain('2일');
  });

  it('3일마다면 배지 반환', () => {
    expect(frequencyBadge('3일마다')).toContain('3일');
  });

  it('주1회면 배지 반환', () => {
    expect(frequencyBadge('주1회')).toContain('1주');
  });

  it('4일마다면 배지 반환', () => {
    expect(frequencyBadge('4일마다')).toContain('4일');
  });
});

// ─── 루틴 쿼리 ─────────────────────────────────────────

describe('queryActiveTemplates', () => {
  it('활성 템플릿 조회 SQL 실행 + tracking_mode 반환', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: 1, name: '운동', time_slot: '낮', frequency: '매일', tracking_mode: 'scheduled' },
      ],
    });

    const result = await queryActiveTemplates(TEST_USER_ID);
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe('운동');
    expect(result[0]?.tracking_mode).toBe('scheduled');
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('tracking_mode'), [
      TEST_USER_ID,
    ]);
  });

  // 자율 루틴도 활성 루틴이다 — 여기서 걸러내면 "활성 루틴 N개" 표시가 거짓이 된다.
  // 모드 분기는 생성 경로(createTodayRecords) 한 곳에서만 한다 (ADR-0061)
  it('WHERE에 모드 필터를 넣지 않음 — 자율 루틴도 활성 목록에 포함', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await queryActiveTemplates(TEST_USER_ID);

    const sql = mockQuery.mock.calls[0]?.[0] as string;
    expect(sql).not.toMatch(/tracking_mode\s*(=|<>|!=|IN)/i);
  });
});

describe('queryTodayRecords', () => {
  it('JOIN 쿼리로 레코드 + 템플릿 정보 조회', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          template_id: 10,
          date: '2026-03-08',
          completed: false,
          name: '운동',
          time_slot: '낮',
          frequency: '매일',
        },
      ],
    });

    const result = await queryTodayRecords('2026-03-08', TEST_USER_ID);
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe('운동');
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('JOIN routine_templates'), [
      '2026-03-08',
      TEST_USER_ID,
    ]);
  });

  // 체크리스트·달성률의 분모가 되는 목록 — 자율 기록이 섞이면 분모 정의가 바뀐다
  it("주기형만 조회 — entry_type = 'scheduled' 격리", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await queryTodayRecords('2026-03-08', TEST_USER_ID);

    const sql = mockQuery.mock.calls[0]?.[0] as string;
    expect(sql).toContain("entry_type = 'scheduled'");
  });
});

describe('queryExistingTemplateIds', () => {
  it('이미 생성된 기록의 template_id 집합 반환', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ template_id: 1 }, { template_id: 3 }],
    });

    const result = await queryExistingTemplateIds('2026-03-08', TEST_USER_ID);
    expect(result).toBeInstanceOf(Set);
    expect(result.has(1)).toBe(true);
    expect(result.has(3)).toBe(true);
    expect(result.has(2)).toBe(false);
  });

  // 자율 기록이 있는 날도 주기형 기록은 만들어야 한다 (ADR-0061)
  it("주기형 기록만 본다 — entry_type = 'scheduled'", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await queryExistingTemplateIds('2026-03-08', TEST_USER_ID);

    const sql = mockQuery.mock.calls[0]?.[0] as string;
    expect(sql).toContain("entry_type = 'scheduled'");
  });
});

describe('queryLastRecordDate', () => {
  it('마지막 기록 날짜 반환', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ date: '2026-03-06' }] });
    const result = await queryLastRecordDate(1, TEST_USER_ID);
    expect(result).toBe('2026-03-06');
  });

  it('기록 없으면 null', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const result = await queryLastRecordDate(999, TEST_USER_ID);
    expect(result).toBeNull();
  });

  it("자율 기록은 빈도 판정에 쓰지 않는다 — entry_type = 'scheduled'", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await queryLastRecordDate(1, TEST_USER_ID);

    const sql = mockQuery.mock.calls[0]?.[0] as string;
    expect(sql).toContain("entry_type = 'scheduled'");
  });
});

describe('createRecord', () => {
  it('INSERT 후 id 반환', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 42 }] });
    const id = await createRecord(1, '2026-03-08', TEST_USER_ID);
    expect(id).toBe(42);
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO routine_records'), [
      1,
      '2026-03-08',
      TEST_USER_ID,
    ]);
  });

  // 기대된 발생을 미리 만드는 자리 — 성격을 DEFAULT에 맡기지 않고 명시한다 (ADR-0061)
  it("entry_type을 'scheduled'로 명시해 INSERT", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 42 }] });
    await createRecord(1, '2026-03-08', TEST_USER_ID);

    const sql = mockQuery.mock.calls[0]?.[0] as string;
    expect(sql).toContain('entry_type');
    expect(sql).toContain("'scheduled'");
  });
});

describe('completeRecord', () => {
  it('UPDATE completed = true 실행', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await completeRecord(42, TEST_USER_ID);
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('completed = true'), [
      42,
      TEST_USER_ID,
    ]);
  });
});

// ─── 일정 쿼리 ─────────────────────────────────────────

describe('queryTodaySchedules', () => {
  it('당일 + 기간 일정 조회', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          title: '회의',
          date: '2026-03-08',
          end_date: null,
          status: 'todo',
          category: '업무',
          memo: null,
        },
      ],
    });

    const result = await queryTodaySchedules('2026-03-08', TEST_USER_ID);
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('회의');
  });
});

describe('countOverdueTasks', () => {
  it('task 타입만 집계하는 정식 정의로 밀린 일정 수 반환 (회귀 가드)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '3' }] });

    const count = await countOverdueTasks('2026-03-08', TEST_USER_ID);
    expect(count).toBe(3);

    // 이번 버그 원인: task 타입 필터 누락 → event 타입이 밀린 일정에 무한 편입.
    // 이 필터가 SQL에서 사라지면 재발하므로 명시적으로 가드한다.
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("COALESCE(c.type, p.type, 'task') = 'task'");
    expect(sql).toContain("s.status = 'todo'");
    // 여러 날 일정은 끝난 날 기준, 반복 회차는 규칙마다 1개 — 웹 밀린 일 버튼과 같은 정의(#711)
    expect(sql).toContain('COALESCE(s.end_date, s.date) < $1');
    expect(sql).toContain("'r' || s.recurrence_id");
    expect(params).toEqual(['2026-03-08', TEST_USER_ID]);
  });

  it('결과 행이 없으면 0', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    expect(await countOverdueTasks('2026-03-08', TEST_USER_ID)).toBe(0);
  });
});

describe('updateScheduleStatus', () => {
  it('상태 업데이트 SQL 실행', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await updateScheduleStatus(1, 'done', TEST_USER_ID);
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('UPDATE schedules'), [
      'done',
      1,
      TEST_USER_ID,
    ]);
  });
});

describe('postponeSchedule', () => {
  it('날짜 변경 + status → todo', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await postponeSchedule(1, '2026-03-09', TEST_USER_ID);
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining("status = 'todo'"), [
      '2026-03-09',
      1,
      TEST_USER_ID,
    ]);
  });
});

describe('querySleepForHome', () => {
  it('밤잠 세그먼트를 LIMIT 1로 자르지 않고 전부 반환 (분할 수면 정합)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await querySleepForHome('2026-03-09', TEST_USER_ID);
    const sql = mockQuery.mock.calls[0]?.[0] as string;
    // night 서브쿼리에 LIMIT 1이 있으면 두 번째 세그먼트가 잘려 총 수면시간이 과소 표기됨
    expect(sql).not.toMatch(/LIMIT\s+1/i);
    expect(sql).toMatch(/sleep_type = 'night'/);
    expect(sql).toMatch(/sleep_type = 'nap'/);
  });
});

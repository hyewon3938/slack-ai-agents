-- 112: 반복 규칙 저장과 회차 생성 (#698, ADR-0073)
-- 배경: 매달 29일처럼 돌아오는 일을 매번 새로 만들었다. 규칙을 한 번 저장하면 회차를
--   다음 달 말까지 평범한 schedules 행으로 미리 만들고, 밤 크론이 그 범위를 늘린다.
-- 규칙(ADR-0073):
--   - 회차는 schedules 한 행이다. recurrence_id·occurrence_date로 규칙과 원래 날짜를 가리키고,
--     (recurrence_id, occurrence_date) 유니크 인덱스가 같은 날짜 회차가 두 번 생기지 않게 한다.
--   - 회차를 만들고 고치고 지우는 일은 DB 함수만 한다. 함수는 SET app.recurrence_sync='on' 절로
--     시스템 작업 표시를 켜고, 표시가 켜진 동안에는 변경 기록(ADR-0054)과 건너뛰기 목록에 남기지 않는다.
--   - 표시가 꺼진 UPDATE가 회차 내용을 바꾸면 occurrence_touched가 true가 된다. 규칙을 고치거나
--     멈추거나 지울 때는 손대지 않은 오늘 이후 회차만 바꾸고, 지난 회차와 손댄 회차는 남긴다.
--   - 사용자가 오늘 이후 회차를 지우면 그 날짜를 규칙의 skip_dates에 넣어 다시 만들지 않는다.
--   - 매월 날짜 규칙은 그 날짜가 없는 달에는 말일에 만든다. 날짜 계산의 오늘은 KST다.
-- 구성:
--   ① 규칙 표 schedule_recurrences
--   ② schedules 회차 열 3개 + CHECK 2개 + 유니크 인덱스
--   ③ 날짜 계산 함수 schedule_recurrence_dates
--   ④ 회차 생성 함수 fill_schedule_recurrence + 밤 크론용 fill_all_schedule_recurrences
--   ⑤ 트리거 — 규칙 변경·삭제, 회차 보호·손댐 표시, 회차 삭제 건너뛰기
--   ⑥ 변경 기록 함수 2개에 시스템 작업 건너뛰기 추가 + 삭제 기록에 recurrence_id
--   ⑦ schedule_fate 끝에 is_recurring 추가
--   ⑧ 자기검증 DO 블록
-- 안전: 파일 전체가 단일 암묵 트랜잭션(migrate.ts). 재실행 idempotent.

-- ═══ ① 규칙 표 ═══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS schedule_recurrences (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id),
  title           TEXT NOT NULL,
  category_id     INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  memo            TEXT,
  important       BOOLEAN NOT NULL DEFAULT false,
  start_time      TIME,
  end_time        TIME,
  kind            TEXT NOT NULL,
  weekdays        SMALLINT[],
  month_day       SMALLINT,
  start_date      DATE NOT NULL,
  paused          BOOLEAN NOT NULL DEFAULT false,
  skip_dates      DATE[] NOT NULL DEFAULT '{}',
  generated_until DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT schedule_recurrences_kind_check
    CHECK (kind IN ('daily', 'weekdays', 'weekly', 'monthly')),
  -- weekdays는 0=일요일 ~ 6=토요일 (JS getDay·PG EXTRACT(DOW)와 같다). 매주 요일 규칙에만 쓴다.
  CONSTRAINT schedule_recurrences_weekdays_check
    CHECK ((kind = 'weekly') = (COALESCE(cardinality(weekdays), 0) > 0)
           AND (weekdays IS NULL OR weekdays <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::SMALLINT[])),
  CONSTRAINT schedule_recurrences_month_day_check
    CHECK ((kind = 'monthly') = (month_day IS NOT NULL)
           AND (month_day IS NULL OR month_day BETWEEN 1 AND 31)),
  CONSTRAINT schedule_recurrences_end_time_needs_start_check
    CHECK (end_time IS NULL OR start_time IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_schedule_recurrences_user ON schedule_recurrences (user_id);

COMMENT ON TABLE schedule_recurrences IS
  '반복 일정 규칙(#698 ADR-0073). 회차는 schedules 행으로 미리 만든다(recurrence_id·occurrence_date). skip_dates는 사용자가 지운 오늘 이후 회차 날짜, generated_until은 회차를 만든 마지막 날짜. 회차 생성은 fill_schedule_recurrence 함수만 한다. 에이전트 역할은 권한 없음.';

-- ═══ ② schedules 회차 열 ══════════════════════════════════
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS recurrence_id INTEGER REFERENCES schedule_recurrences(id);
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS occurrence_date DATE;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS occurrence_touched BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'schedules_occurrence_pair_check') THEN
    ALTER TABLE schedules ADD CONSTRAINT schedules_occurrence_pair_check
      CHECK ((recurrence_id IS NULL) = (occurrence_date IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'schedules_occurrence_touched_check') THEN
    ALTER TABLE schedules ADD CONSTRAINT schedules_occurrence_touched_check
      CHECK (recurrence_id IS NOT NULL OR NOT occurrence_touched);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_schedules_recurrence_occurrence
  ON schedules (recurrence_id, occurrence_date) WHERE recurrence_id IS NOT NULL;

COMMENT ON COLUMN schedules.recurrence_id IS '반복 규칙 id(#698). 회차가 아니면 NULL. 규칙 함수만 쓴다.';
COMMENT ON COLUMN schedules.occurrence_date IS '회차의 원래 날짜(#698). 회차를 옮겨도 그대로다.';
COMMENT ON COLUMN schedules.occurrence_touched IS '사용자가 회차 내용을 바꿨는지(#698). true면 규칙을 고쳐도 이 회차는 그대로 둔다.';

-- ═══ ③ 날짜 계산 함수 ═════════════════════════════════════
-- p_from~p_to 사이에서 규칙 종류에 맞고 skip 목록에 없는 날짜. 매월 날짜는 그 달 말일을 넘지 않는다.
CREATE OR REPLACE FUNCTION schedule_recurrence_dates(
  p_kind TEXT, p_weekdays SMALLINT[], p_month_day SMALLINT,
  p_from DATE, p_to DATE, p_skip DATE[]
) RETURNS SETOF DATE
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT d
    FROM (SELECT p_from + i AS d FROM generate_series(0, p_to - p_from) AS i) days
   WHERE NOT (d = ANY (COALESCE(p_skip, '{}'::DATE[])))
     AND CASE p_kind
           WHEN 'daily'    THEN true
           WHEN 'weekdays' THEN EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
           WHEN 'weekly'   THEN EXTRACT(DOW FROM d)::SMALLINT = ANY (p_weekdays)
           WHEN 'monthly'  THEN EXTRACT(DAY FROM d) = LEAST(
                                  p_month_day,
                                  EXTRACT(DAY FROM (date_trunc('month', d::timestamp) + INTERVAL '1 month - 1 day')))
           ELSE false
         END
   ORDER BY d
$$;

-- ═══ ④ 회차 생성 함수 ═════════════════════════════════════
-- p_full = true (규칙 생성·수정 트리거): 오늘부터 GREATEST(generated_until, 다음 달 말)까지 다시 맞춘다.
--   규칙에서 빠진 손대지 않은 회차는 지우고, 남는 회차는 그 자리에서 고치고(일정 id 유지), 빠진 날짜는 채운다.
-- p_full = false (밤 크론): generated_until 다음 날부터 다음 달 말까지 새 날짜만 INSERT한다.
--   기존 회차 행을 건드리지 않아서 사용자의 회차 삭제(회차 행 → 규칙 행 순으로 잠금)와 교착하지 않는다.
-- 멈춘 규칙은 두 모드 모두 손대지 않은 오늘 이후 회차를 지운다.
-- 반환: 새로 만든 회차 수.
CREATE OR REPLACE FUNCTION fill_schedule_recurrence(p_id INTEGER, p_full BOOLEAN DEFAULT false)
RETURNS INTEGER
LANGUAGE plpgsql
SET app.recurrence_sync = 'on'
SET search_path = public, pg_temp
AS $$
DECLARE
  r         schedule_recurrences%ROWTYPE;
  v_today   DATE := (now() AT TIME ZONE 'Asia/Seoul')::DATE;
  v_horizon DATE;
  v_from    DATE;
  v_to      DATE;
  v_skip    DATE[];
  v_added   INTEGER := 0;
BEGIN
  v_horizon := (date_trunc('month', v_today) + INTERVAL '2 month - 1 day')::DATE;

  SELECT * INTO r FROM schedule_recurrences WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- 지난 skip 날짜는 다시 만들 일이 없으므로 정리한다(목록이 커지지 않게).
  v_skip := ARRAY(SELECT x FROM unnest(r.skip_dates) AS x WHERE x >= v_today ORDER BY x);

  IF r.paused THEN
    DELETE FROM schedules
     WHERE recurrence_id = p_id AND occurrence_date >= v_today AND NOT occurrence_touched;
    UPDATE schedule_recurrences SET skip_dates = v_skip
     WHERE id = p_id AND skip_dates IS DISTINCT FROM v_skip;
    RETURN 0;
  END IF;

  IF p_full THEN
    v_from := GREATEST(r.start_date, v_today);
    v_to   := GREATEST(COALESCE(r.generated_until, v_horizon), v_horizon);

    DELETE FROM schedules s
     WHERE s.recurrence_id = p_id
       AND s.occurrence_date >= v_today
       AND NOT s.occurrence_touched
       AND s.occurrence_date NOT IN (
             SELECT schedule_recurrence_dates(r.kind, r.weekdays, r.month_day, v_from, v_to, v_skip));

    UPDATE schedules s
       SET title = r.title, category_id = r.category_id, memo = r.memo, important = r.important,
           start_time = r.start_time, end_time = r.end_time
     WHERE s.recurrence_id = p_id
       AND s.occurrence_date >= v_today
       AND NOT s.occurrence_touched
       AND (s.title, s.category_id, s.memo, s.important, s.start_time, s.end_time)
           IS DISTINCT FROM (r.title, r.category_id, r.memo, r.important, r.start_time, r.end_time);
  ELSE
    v_from := GREATEST(COALESCE(r.generated_until + 1, r.start_date), r.start_date, v_today);
    v_to   := v_horizon;
  END IF;

  IF v_from <= v_to THEN
    INSERT INTO schedules
      (user_id, title, date, status, category_id, memo, important, start_time, end_time,
       recurrence_id, occurrence_date)
    SELECT r.user_id, r.title, d, 'todo', r.category_id, r.memo, r.important, r.start_time, r.end_time,
           p_id, d
      FROM schedule_recurrence_dates(r.kind, r.weekdays, r.month_day, v_from, v_to, v_skip) AS d
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_added = ROW_COUNT;
  END IF;

  UPDATE schedule_recurrences
     SET generated_until = GREATEST(COALESCE(generated_until, v_to), v_to),
         skip_dates = v_skip
   WHERE id = p_id
     AND (generated_until IS DISTINCT FROM GREATEST(COALESCE(generated_until, v_to), v_to)
          OR skip_dates IS DISTINCT FROM v_skip);

  RETURN v_added;
END;
$$;

-- 밤 크론: 다음 달 말까지 회차가 차지 않은 규칙마다 새 날짜를 채운다. 반환: 새로 만든 회차 수.
CREATE OR REPLACE FUNCTION fill_all_schedule_recurrences()
RETURNS INTEGER
LANGUAGE plpgsql
SET app.recurrence_sync = 'on'
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today   DATE := (now() AT TIME ZONE 'Asia/Seoul')::DATE;
  v_horizon DATE;
  v_id      INTEGER;
  v_total   INTEGER := 0;
BEGIN
  v_horizon := (date_trunc('month', v_today) + INTERVAL '2 month - 1 day')::DATE;
  FOR v_id IN
    SELECT id FROM schedule_recurrences
     WHERE NOT paused
       AND (generated_until IS NULL OR generated_until < v_horizon)
       AND start_date <= v_horizon
     ORDER BY id
  LOOP
    v_total := v_total + fill_schedule_recurrence(v_id, false);
  END LOOP;
  RETURN v_total;
END;
$$;

-- 앱 역할(웹 프록시·크론)만 부른다. 에이전트 역할의 실행 권한은 권한 동기화가 시작할 때 다시 회수한다.
REVOKE EXECUTE ON FUNCTION fill_schedule_recurrence(INTEGER, BOOLEAN) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fill_all_schedule_recurrences() FROM PUBLIC;

-- ═══ ⑤ 트리거 ═════════════════════════════════════════════
-- ⑤-1 규칙 생성·수정 → 회차 다시 맞추기. 규칙 열이 바뀔 때만 부른다(skip_dates·generated_until만
--     바뀌는 UPDATE는 건너뛴다 — 회차 삭제 트리거와 생성 함수가 그 두 열을 쓴다).
CREATE OR REPLACE FUNCTION schedule_recurrence_changed()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM fill_schedule_recurrence(NEW.id, true);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS schedule_recurrences_fill ON schedule_recurrences;
CREATE TRIGGER schedule_recurrences_fill
  AFTER INSERT ON schedule_recurrences
  FOR EACH ROW EXECUTE FUNCTION schedule_recurrence_changed();

DROP TRIGGER IF EXISTS schedule_recurrences_refill ON schedule_recurrences;
CREATE TRIGGER schedule_recurrences_refill
  AFTER UPDATE ON schedule_recurrences
  FOR EACH ROW
  WHEN ((OLD.kind, OLD.weekdays, OLD.month_day, OLD.start_date, OLD.paused, OLD.title,
         OLD.category_id, OLD.memo, OLD.important, OLD.start_time, OLD.end_time)
        IS DISTINCT FROM
        (NEW.kind, NEW.weekdays, NEW.month_day, NEW.start_date, NEW.paused, NEW.title,
         NEW.category_id, NEW.memo, NEW.important, NEW.start_time, NEW.end_time))
  EXECUTE FUNCTION schedule_recurrence_changed();

-- updated_at은 사용자가 규칙 열을 바꿀 때만 갱신한다.
CREATE OR REPLACE FUNCTION touch_schedule_recurrence_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schedule_recurrences_updated_at ON schedule_recurrences;
CREATE TRIGGER schedule_recurrences_updated_at
  BEFORE UPDATE ON schedule_recurrences
  FOR EACH ROW
  WHEN ((OLD.kind, OLD.weekdays, OLD.month_day, OLD.start_date, OLD.paused, OLD.title,
         OLD.category_id, OLD.memo, OLD.important, OLD.start_time, OLD.end_time)
        IS DISTINCT FROM
        (NEW.kind, NEW.weekdays, NEW.month_day, NEW.start_date, NEW.paused, NEW.title,
         NEW.category_id, NEW.memo, NEW.important, NEW.start_time, NEW.end_time))
  EXECUTE FUNCTION touch_schedule_recurrence_updated_at();

-- ⑤-2 규칙 삭제 직전: 손대지 않은 오늘 이후 회차는 지우고, 나머지 회차는 규칙에서 떼어 평범한 일정으로 남긴다.
--     FK는 기본 NO ACTION이라, 떼어 내지 못한 회차가 남으면 규칙 삭제가 실패한다.
CREATE OR REPLACE FUNCTION detach_schedule_recurrence()
RETURNS TRIGGER
LANGUAGE plpgsql
SET app.recurrence_sync = 'on'
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM schedules
   WHERE recurrence_id = OLD.id
     AND occurrence_date >= (now() AT TIME ZONE 'Asia/Seoul')::DATE
     AND NOT occurrence_touched;
  UPDATE schedules
     SET recurrence_id = NULL, occurrence_date = NULL, occurrence_touched = false
   WHERE recurrence_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS schedule_recurrences_detach ON schedule_recurrences;
CREATE TRIGGER schedule_recurrences_detach
  BEFORE DELETE ON schedule_recurrences
  FOR EACH ROW EXECUTE FUNCTION detach_schedule_recurrence();

-- ⑤-3 회차 보호와 손댐 표시: 시스템 작업이 아니면 회차 열을 새로 넣거나 바꿀 수 없다.
--     회차 내용(제목·날짜·상태 등)을 바꾸면 occurrence_touched를 세우고, 이 열을 직접 내리는 것도 막는다.
CREATE OR REPLACE FUNCTION guard_schedule_occurrence()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('app.recurrence_sync', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.recurrence_id IS NOT NULL OR NEW.occurrence_date IS NOT NULL THEN
      RAISE EXCEPTION '반복 회차는 반복 규칙으로만 만들 수 있습니다 (recurrence_id·occurrence_date는 넣지 마세요)'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.occurrence_touched := false;
    RETURN NEW;
  END IF;

  IF NEW.recurrence_id IS DISTINCT FROM OLD.recurrence_id
     OR NEW.occurrence_date IS DISTINCT FROM OLD.occurrence_date THEN
    RAISE EXCEPTION '반복 회차의 recurrence_id·occurrence_date는 바꿀 수 없습니다'
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.recurrence_id IS NOT NULL
     AND (NEW.title, NEW.date, NEW.end_date, NEW.status, NEW.category_id, NEW.memo, NEW.important,
          NEW.start_time, NEW.end_time)
         IS DISTINCT FROM
         (OLD.title, OLD.date, OLD.end_date, OLD.status, OLD.category_id, OLD.memo, OLD.important,
          OLD.start_time, OLD.end_time) THEN
    NEW.occurrence_touched := true;
  ELSE
    NEW.occurrence_touched := OLD.occurrence_touched;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schedules_occurrence_guard ON schedules;
CREATE TRIGGER schedules_occurrence_guard
  BEFORE INSERT OR UPDATE ON schedules
  FOR EACH ROW EXECUTE FUNCTION guard_schedule_occurrence();

-- ⑤-4 회차 삭제 → 규칙의 skip_dates에 원래 날짜 추가. 에이전트 역할은 규칙 표 권한이 없어서
--     SECURITY DEFINER로 실행하고 search_path를 고정한다. 오늘(KST) 이후 날짜만 넣는다.
CREATE OR REPLACE FUNCTION skip_deleted_schedule_occurrence()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('app.recurrence_sync', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF OLD.occurrence_date >= (now() AT TIME ZONE 'Asia/Seoul')::DATE THEN
    UPDATE schedule_recurrences
       SET skip_dates = array_append(skip_dates, OLD.occurrence_date)
     WHERE id = OLD.recurrence_id
       AND NOT (OLD.occurrence_date = ANY (skip_dates));
  END IF;
  RETURN OLD;
END;
$$;

REVOKE EXECUTE ON FUNCTION skip_deleted_schedule_occurrence() FROM PUBLIC;

DROP TRIGGER IF EXISTS schedules_occurrence_skip ON schedules;
CREATE TRIGGER schedules_occurrence_skip
  AFTER DELETE ON schedules
  FOR EACH ROW WHEN (OLD.recurrence_id IS NOT NULL)
  EXECUTE FUNCTION skip_deleted_schedule_occurrence();

-- ═══ ⑥ 변경 기록 함수 — 시스템 작업 건너뛰기 ══════════════
-- 풀 연결에서는 한 번 쓴 사용자 정의 설정이 빈 문자열로 남으므로 IS NOT NULL이 아니라 = 'on'으로 검사한다.
CREATE OR REPLACE FUNCTION record_schedule_date_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.recurrence_sync', true) = 'on' THEN
    RETURN NEW;
  END IF;
  INSERT INTO schedule_changes
    (user_id, schedule_id, change_type, before_value, after_value, schedule_created_at)
  VALUES
    (NEW.user_id, NEW.id, 'date_changed',
     jsonb_build_object('date', OLD.date),
     jsonb_build_object('date', NEW.date),
     NEW.created_at);
  RETURN NEW;
END;
$$;

-- 회차를 지운 기록에는 recurrence_id를 함께 남겨 schedule_fate가 반복 회차를 구분하게 한다.
CREATE OR REPLACE FUNCTION record_schedule_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.recurrence_sync', true) = 'on' THEN
    RETURN OLD;
  END IF;
  INSERT INTO schedule_changes
    (user_id, schedule_id, change_type, before_value, after_value, schedule_created_at)
  VALUES
    (OLD.user_id, OLD.id, 'deleted',
     jsonb_build_object('date', OLD.date, 'status', OLD.status, 'category_id', OLD.category_id)
       || CASE WHEN OLD.recurrence_id IS NOT NULL
               THEN jsonb_build_object('recurrence_id', OLD.recurrence_id)
               ELSE '{}'::jsonb END,
     NULL,
     OLD.created_at);
  RETURN OLD;
END;
$$;

-- ═══ ⑦ schedule_fate — is_recurring 추가 ══════════════════
-- 106 §③ 정의 유지 + 끝에 is_recurring만 추가(CREATE OR REPLACE VIEW는 끝에 열 추가만 허용).
-- 반복 회차는 규칙을 만든 날과 밤 크론이 돈 날에 코호트가 몰리므로 코호트 집계에서 거를 수 있게 한다.
CREATE OR REPLACE VIEW schedule_fate AS
WITH postpones AS (
  -- (일정×하루) 순변위 미룸 일수 — 신호 SQL과 동일 의미론 (30분 유예 포함).
  SELECT schedule_id, COUNT(*) AS net_postpone_days
  FROM (
    SELECT schedule_id, DATE(changed_at AT TIME ZONE 'Asia/Seoul') AS day,
           (array_agg((before_value->>'date')::date ORDER BY changed_at ASC))[1]  AS first_b,
           (array_agg((after_value->>'date')::date ORDER BY changed_at DESC))[1] AS last_a
    FROM schedule_changes
    WHERE change_type='date_changed'
      AND before_value->>'date' IS NOT NULL AND after_value->>'date' IS NOT NULL
      AND (schedule_created_at IS NULL OR changed_at > schedule_created_at + INTERVAL '30 minutes')
    GROUP BY schedule_id, DATE(changed_at AT TIME ZONE 'Asia/Seoul')
  ) g WHERE last_a > first_b GROUP BY schedule_id
), tombstones AS (
  SELECT schedule_id, user_id, schedule_created_at,
         (before_value->>'category_id')::int AS category_id,
         before_value->>'status' AS status_at_deletion,
         changed_at AS deleted_at,
         delete_reason_category,
         (before_value ? 'recurrence_id') AS is_recurring
  FROM schedule_changes WHERE change_type='deleted'
)
SELECT s.user_id, s.id AS schedule_id,
       DATE(s.created_at AT TIME ZONE 'Asia/Seoul') AS cohort_date,
       s.category_id, s.status AS final_status, false AS is_deleted,
       NULL::timestamptz AS deleted_at,
       COALESCE(p.net_postpone_days, 0) AS net_postpone_days,
       NULL::text AS delete_reason_category,
       (s.recurrence_id IS NOT NULL) AS is_recurring
FROM schedules s LEFT JOIN postpones p ON p.schedule_id = s.id
UNION ALL
SELECT t.user_id, t.schedule_id,
       DATE(t.schedule_created_at AT TIME ZONE 'Asia/Seoul') AS cohort_date,
       t.category_id, t.status_at_deletion AS final_status, true AS is_deleted,
       t.deleted_at,
       COALESCE(p.net_postpone_days, 0) AS net_postpone_days,
       t.delete_reason_category,
       t.is_recurring
FROM tombstones t LEFT JOIN postpones p ON p.schedule_id = t.schedule_id;

COMMENT ON VIEW schedule_fate IS
  '일정 단위 궤적 — 생성일(KST cohort_date) 코호트 추적 기반 (#572 ADR-0054, #574 선행). 살아있는 일정(schedules) + 삭제 일정(tombstone) 합집합으로 생존 편향 방지. net_postpone_days는 (일정×하루) 순변위 미룸 일수. delete_reason_category(#590 ADR-0060)로 삭제 사유 슬라이스 가능(살아있는 일정은 NULL). is_recurring(#698 ADR-0073)은 반복 회차 여부 — 회차는 규칙 생성일·밤 크론 실행일에 코호트가 몰리므로 코호트 집계에서는 거르거나 따로 센다. 반복 회차를 떼어 낸 뒤 지운 일정은 false.';

-- ═══ ⑧ 자기검증 DO 블록 ═══════════════════════════════════
-- 임시 규칙으로 생성 → 수정 → 회차 옮기기 → 회차 삭제 → 다시 맞추기 → 멈춤 → 삭제를 거치며
-- 회차 수, 손댐 표시, skip_dates, 변경 기록을 확인한 뒤 테스트 행을 모두 지운다.
DO $$
DECLARE
  v_today   DATE := (now() AT TIME ZONE 'Asia/Seoul')::DATE;
  v_horizon DATE := (date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::DATE)
                     + INTERVAL '2 month - 1 day')::DATE;
  v_rid     INTEGER;
  v_cnt     INTEGER;
  v_moved   INTEGER;
  v_gone    INTEGER;
  v_ids     INTEGER[];
  v_audit   INTEGER;
  v_skip    DATE[];
  v_guard   BOOLEAN := false;
BEGIN
  INSERT INTO schedule_recurrences (user_id, title, kind, start_date)
  VALUES (1, '__migration_112_selftest__', 'daily', v_today)
  RETURNING id INTO v_rid;

  -- 생성: 오늘부터 다음 달 말까지 매일, 변경 기록 없음
  SELECT count(*) INTO v_cnt FROM schedules WHERE recurrence_id = v_rid;
  IF v_cnt <> (v_horizon - v_today + 1) THEN
    RAISE EXCEPTION '[112⑧] 생성 회차 수 % (기대 %)', v_cnt, v_horizon - v_today + 1;
  END IF;
  IF (SELECT generated_until FROM schedule_recurrences WHERE id = v_rid) <> v_horizon THEN
    RAISE EXCEPTION '[112⑧] generated_until이 다음 달 말이 아님';
  END IF;
  SELECT array_agg(id) INTO v_ids FROM schedules WHERE recurrence_id = v_rid;

  -- 회차 옮기기(사용자 UPDATE): 손댐 표시 + 날짜 변경 기록 1건
  SELECT id INTO v_moved FROM schedules WHERE recurrence_id = v_rid AND occurrence_date = v_today + 1;
  UPDATE schedules SET date = v_today + 10 WHERE id = v_moved;
  IF NOT (SELECT occurrence_touched FROM schedules WHERE id = v_moved) THEN
    RAISE EXCEPTION '[112⑧] 옮긴 회차의 손댐 표시가 서지 않음';
  END IF;

  -- 회차 삭제(사용자 DELETE): skip_dates 추가 + 삭제 기록에 recurrence_id
  SELECT id INTO v_gone FROM schedules WHERE recurrence_id = v_rid AND occurrence_date = v_today + 2;
  DELETE FROM schedules WHERE id = v_gone;
  SELECT skip_dates INTO v_skip FROM schedule_recurrences WHERE id = v_rid;
  IF v_skip IS DISTINCT FROM ARRAY[v_today + 2] THEN
    RAISE EXCEPTION '[112⑧] skip_dates %', v_skip;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM schedule_changes
                  WHERE schedule_id = v_gone AND change_type = 'deleted'
                    AND (before_value->>'recurrence_id')::int = v_rid) THEN
    RAISE EXCEPTION '[112⑧] 회차 삭제 기록에 recurrence_id 없음';
  END IF;

  -- 규칙 수정(제목): 손대지 않은 회차만 그 자리에서 바뀌고(id 유지) 지운 날짜는 다시 생기지 않음
  UPDATE schedule_recurrences SET title = '__migration_112_selftest_2__' WHERE id = v_rid;
  IF EXISTS (SELECT 1 FROM schedules
              WHERE recurrence_id = v_rid AND NOT occurrence_touched
                AND title <> '__migration_112_selftest_2__') THEN
    RAISE EXCEPTION '[112⑧] 규칙 수정이 손대지 않은 회차에 반영되지 않음';
  END IF;
  IF (SELECT title FROM schedules WHERE id = v_moved) <> '__migration_112_selftest__' THEN
    RAISE EXCEPTION '[112⑧] 손댄 회차가 규칙 수정으로 바뀜';
  END IF;
  IF EXISTS (SELECT 1 FROM schedules WHERE recurrence_id = v_rid AND occurrence_date = v_today + 2) THEN
    RAISE EXCEPTION '[112⑧] 지운 회차가 다시 생김';
  END IF;
  IF EXISTS (SELECT 1 FROM schedules s WHERE s.recurrence_id = v_rid AND NOT (s.id = ANY (v_ids))) THEN
    RAISE EXCEPTION '[112⑧] 규칙 수정이 회차를 새 id로 다시 만듦';
  END IF;

  -- 같은 결과: 크론 모드를 다시 돌려도 새 회차 없음
  IF fill_schedule_recurrence(v_rid, false) <> 0 THEN
    RAISE EXCEPTION '[112⑧] 같은 범위를 다시 채웠는데 회차가 늘어남';
  END IF;

  -- 시스템 작업은 변경 기록에 남지 않음: 옮기기 1건 + 삭제 1건만
  SELECT count(*) INTO v_audit FROM schedule_changes WHERE schedule_id = ANY (v_ids);
  IF v_audit <> 2 THEN
    RAISE EXCEPTION '[112⑧] 변경 기록 % 건 (기대 2)', v_audit;
  END IF;

  -- 보호: 사용자가 회차 열을 넣거나 바꾸지 못함
  BEGIN
    UPDATE schedules SET occurrence_date = v_today + 30 WHERE id = v_moved;
  EXCEPTION WHEN check_violation THEN
    v_guard := true;
  END;
  IF NOT v_guard THEN RAISE EXCEPTION '[112⑧] 회차 열 변경이 막히지 않음'; END IF;

  -- 멈춤: 손대지 않은 오늘 이후 회차는 지우고 손댄 회차는 남김
  UPDATE schedule_recurrences SET paused = true WHERE id = v_rid;
  SELECT count(*) INTO v_cnt FROM schedules WHERE recurrence_id = v_rid;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION '[112⑧] 멈춘 뒤 남은 회차 % (기대 1)', v_cnt;
  END IF;

  -- 규칙 삭제: 남은 회차는 평범한 일정으로 떼어 냄
  DELETE FROM schedule_recurrences WHERE id = v_rid;
  IF NOT EXISTS (SELECT 1 FROM schedules
                  WHERE id = v_moved AND recurrence_id IS NULL AND occurrence_date IS NULL
                    AND NOT occurrence_touched) THEN
    RAISE EXCEPTION '[112⑧] 규칙 삭제 뒤 회차가 떼어지지 않음';
  END IF;
  SELECT count(*) INTO v_audit FROM schedule_changes WHERE schedule_id = ANY (v_ids);
  IF v_audit <> 2 THEN
    RAISE EXCEPTION '[112⑧] 멈춤·삭제가 변경 기록을 남김 (% 건)', v_audit;
  END IF;

  -- 정리: 떼어 낸 테스트 일정과 테스트 변경 기록
  DELETE FROM schedules WHERE id = v_moved;
  DELETE FROM schedule_changes WHERE schedule_id = ANY (v_ids);
  RAISE NOTICE '[112⑧] 반복 규칙 생성·수정·옮기기·삭제·멈춤·규칙 삭제 자기검증 OK';
END $$;

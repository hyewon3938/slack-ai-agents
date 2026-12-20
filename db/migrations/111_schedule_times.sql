-- 111: 일정 시작·끝 시각 (#697)
-- 배경: 시각이 필요한 일정은 제목에 "14시 치과"처럼 적어 왔다. 시각을 별도 열로 두어
--   카드에 표시하고 같은 날 안에서 시작 시각 순으로 정렬한다.
-- 규칙:
--   - 두 열 모두 선택 입력이다. 시각 없는 일정은 지금처럼 NULL로 둔다.
--   - 여러 날 일정이면 start_time은 date(시작일)의 시각, end_time은 end_date(끝 날)의 시각이다.
--   - end_time은 start_time이 있을 때만 넣는다 (CHECK).
--   - 하루 일정의 end_time >= start_time 검사는 웹 폼이 맡는다. 여러 날 일정을 하루로 옮길 때
--     저장이 막히지 않게 DB에서는 순서를 강제하지 않는다.
--   - 제목에 적어 둔 기존 시각은 옮기지 않는다.
-- 안전: 파일 전체가 단일 암묵 트랜잭션(migrate.ts). 재실행 idempotent.

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS start_time TIME;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS end_time TIME;

COMMENT ON COLUMN schedules.start_time IS
  '시작 시각 (#697). 선택 입력. 여러 날 일정이면 date(시작일)의 시각.';
COMMENT ON COLUMN schedules.end_time IS
  '끝 시각 (#697). 선택 입력, start_time이 있을 때만. 여러 날 일정이면 end_date(끝 날)의 시각.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'schedules'::regclass
                    AND conname = 'schedules_end_time_needs_start_check') THEN
    ALTER TABLE schedules ADD CONSTRAINT schedules_end_time_needs_start_check
      CHECK (end_time IS NULL OR start_time IS NOT NULL);
  END IF;
END $$;

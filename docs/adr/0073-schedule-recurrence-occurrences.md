# 0073. 반복 일정을 규칙 표와 미리 만든 회차 행으로 저장

- Status: Accepted
- Date: 2026-12-20
- Related: #698, #696, [ADR-0054](0054-audit-net-displacement-and-trigger-writer.md), [ADR-0067](0067-sql-tool-db-role.md)
- Tags: db, schedule, trigger, cron

## Context

매주 같은 요일에 하는 일이나 매달 같은 날에 하는 일을 지금은 일정마다 새로 만들어야 합니다. 반복 일정을 넣으려면 아래 조건을 함께 맞춰야 했습니다.

- 캘린더, 백로그, 봇의 오늘 일정, 23:55 리뷰가 모두 `schedules` 행을 읽습니다. 반복 일정만 따로 계산하는 경로를 만들면 이 화면과 알림을 전부 고쳐야 합니다.
- `schedules`에는 날짜 이동과 삭제를 기록하는 트리거가 있고(ADR-0054), 이 기록은 일정이 얼마나 미뤄지고 지워지는지 보는 `schedule_fate` 집계의 원본입니다. 시스템이 회차를 만들고 지우는 작업까지 기록되면 집계가 사용자 행동과 섞입니다.
- 봇의 SQL 도구는 별도 DB 역할로 돌고(ADR-0067), 이 역할은 `schedules`에 읽기와 쓰기 권한이 모두 있습니다. 봇이 회차 하나를 옮기거나 지우는 일은 지금처럼 돼야 하고, 규칙 자체를 바꾸는 일은 웹에서만 하기로 했습니다.
- 웹 대시보드의 DB 프록시는 허용한 문장만 통과시켜서 `CALL`과 `set_config`를 쓸 수 없습니다.

## Decision

반복 규칙은 `schedule_recurrences` 표에 두고, 회차는 평범한 `schedules` 행으로 미리 만들어 둡니다. 회차를 만드는 범위는 KST 오늘이 속한 달의 다음 달 말일까지입니다.

```
schedule_recurrences (규칙)
  kind: daily | weekdays | weekly | monthly
  weekdays SMALLINT[]   -- weekly일 때 요일 (0=일)
  month_day             -- monthly일 때 날짜, 그 달에 없는 날이면 말일
  start_date, paused, skip_dates DATE[], generated_until
  category_id → categories ON DELETE RESTRICT

schedules (회차)
  recurrence_id, occurrence_date, occurrence_touched
  UNIQUE (recurrence_id, occurrence_date) WHERE recurrence_id IS NOT NULL
```

### 회차 만들기

- `fill_schedule_recurrence(id, full)` 함수가 규칙 하나의 회차를 맞춥니다. 규칙 행을 잠그고, 이미 지난 skip 날짜를 정리한 뒤 날짜 계산 함수 `schedule_recurrence_dates`가 돌려준 날짜로 회차를 만듭니다.
- full 모드는 규칙을 만들거나 바꿨을 때 씁니다. 오늘부터 범위 끝까지 규칙에서 빠진 날짜의 회차는 지우고, 남는 회차는 id를 유지한 채 제목·시각 같은 내용을 새 규칙 값으로 고치고, 빈 날짜에는 새로 넣습니다. 사용자가 손댄 회차는 그대로 둡니다.
- 크론 모드는 `generated_until` 다음 날부터 범위 끝까지 새 회차를 넣기만 합니다. 넣기만 해서 사용자의 삭제와 같은 행을 두고 다툴 일이 없습니다.
- INSERT는 유니크 인덱스에 `ON CONFLICT DO NOTHING`으로 넣어서 몇 번을 다시 돌려도 결과가 같습니다.
- 규칙 표의 AFTER INSERT 트리거와, 규칙 열이 바뀐 경우에만 도는 AFTER UPDATE 트리거가 full 모드를 부릅니다. 밤 크론은 00:10 KST에 `fill_all_schedule_recurrences()`로 전체 규칙에 크론 모드를 돌립니다. 23:55 리뷰와 겹치지 않고, 매달 1일 새벽에 바로 다음 달 회차가 생기는 시각입니다.
- 멈춘 규칙은 손대지 않은 미래 회차를 지우고 새로 만들지 않습니다.

### 사용자가 손댄 회차

- `occurrence_touched`가 손댄 회차 표시입니다. `schedules`의 BEFORE 트리거가 내용 열 9개(제목, 날짜, 끝 날짜, 상태, 카테고리, 메모, 중요, 시작·끝 시각) 가운데 하나라도 바뀌면 true로 바꿉니다.
- 같은 트리거가 회차 열 3개를 직접 넣거나 바꾸는 문장을 막습니다. 시스템 작업 중에만 통과시킵니다.

### 지운 회차

- 회차가 지워지면 AFTER DELETE 트리거가 그 날짜를 규칙의 `skip_dates`에 넣어서 다시 만들지 않습니다. 오늘 이후 날짜만 넣습니다.
- 봇의 DB 역할에는 규칙 표 권한이 없어서, 이 트리거는 SECURITY DEFINER로 만들었습니다. 봇이 여러 회차를 한 번에 지워도 skip 목록에 모두 들어갑니다.

### 시스템 작업 표시

- fill 함수는 함수 단위 설정 `SET app.recurrence_sync = 'on'`으로 돕니다. 변경 기록 함수 `record_schedule_date_change`와 `record_schedule_deletion`은 이 값이 `'on'`이면 기록을 건너뜁니다.
- 함수가 끝나면 값이 원래대로 돌아와서, 같은 트랜잭션의 사용자 작업은 그대로 기록됩니다. 풀 연결에서는 한 번 쓰인 설정이 빈 문자열로 남기 때문에 `IS NOT NULL`로 판정하지 않고 `= 'on'`으로 비교합니다.
- 삭제 기록의 `before_value`에 `recurrence_id`를 넣고, `schedule_fate` 뷰에 `is_recurring` 열을 더해 회차와 일반 일정을 나눠 볼 수 있게 했습니다.

### 규칙 삭제와 카테고리

- 규칙을 지우면 BEFORE DELETE 트리거가 손대지 않은 미래 회차는 지우고, 지난 회차와 손댄 회차는 회차 열을 비워 일반 일정으로 남깁니다.
- 규칙이 쓰는 카테고리는 지울 수 없게 `ON DELETE RESTRICT`로 막았습니다. 웹은 지금 FK 오류를 카테고리 삭제 실패로 보여 주고, 안내 문구는 반복 일정 화면 작업에서 다룹니다.

### 권한

- `fill_schedule_recurrence`와 `fill_all_schedule_recurrences`는 PUBLIC 실행 권한을 회수했습니다. 트리거로 부를 때는 실행 권한 검사가 없어서 웹과 봇의 쓰기는 그대로 동작합니다.
- 봇 SQL 도구의 표 권한 목록에 `schedule_recurrences: NONE`을 넣었습니다.

## Alternatives considered

### A. 화면을 그릴 때 규칙에서 회차를 계산

- 장점: 회차 행이 없어서 저장 공간과 크론이 필요 없습니다.
- 단점: 캘린더, 백로그, 봇 조회, 크론 리뷰가 모두 계산 경로를 따로 가져야 합니다. 회차 하나를 옮기거나 끝냈다는 상태는 결국 예외 행으로 저장해야 해서 저장 방식이 두 가지가 됩니다.
- 기각 이유: `schedules` 행 하나만 읽는 지금 구조를 지키는 쪽이 고칠 곳이 훨씬 적습니다.

### B. `updated_at = created_at`으로 손대지 않은 회차 판별

- 장점: 열을 더하지 않아도 됩니다.
- 단점: `trg_schedules_updated_at`이 모든 UPDATE에서 `updated_at`을 바꾸기 때문에, 시스템이 규칙 변경을 회차에 반영해도 손댄 것으로 보입니다.
- 기각 이유: 판별이 틀려서 `occurrence_touched` 열을 따로 두었습니다.

### C. 규칙 삭제에 `ON DELETE SET NULL`

- 장점: 트리거 없이 회차가 일반 일정으로 남습니다.
- 단점: 손대지 않은 미래 회차까지 전부 남아서 사용자가 하나씩 지워야 하고, 회차마다 UPDATE가 일어나 변경 기록과 손댄 표시도 흐려집니다.
- 기각 이유: 지울 회차와 남길 회차를 나누려면 BEFORE DELETE 트리거가 필요했습니다.

### D. PROCEDURE나 트랜잭션 단위 `set_config`로 시스템 작업 표시

- 장점: 한 번 켜면 트랜잭션 안의 모든 문장에 적용됩니다.
- 단점: 웹 DB 프록시가 `CALL`과 `set_config`를 막습니다. 트랜잭션 전체에 켜면 같은 트랜잭션에서 사용자가 지운 일정의 기록까지 빠집니다.
- 기각 이유: 함수 단위 `SET`이 범위가 정확하고 프록시 제한에도 걸리지 않습니다.

### E. `occurrence_touched`로 변경 기록을 거르기

- 장점: 시스템 표시 설정이 필요 없습니다.
- 단점: 사용자가 손대지 않은 회차를 그대로 지우는 경우가 기록에서 빠집니다.
- 기각 이유: 기록에서 빼야 하는 것은 시스템 작업이라, 손댄 여부와 무관하게 작업 주체로 판정했습니다.

### F. 규칙 표와 미리 만든 회차 행 (채택)

(참고: Decision 섹션에 상세)

## Consequences

### 장점

- 회차가 평범한 일정 행이라 캘린더, 백로그, 봇, 알림이 고치지 않고 반복 일정을 보여 줍니다.
- 시스템이 만들고 지운 회차는 변경 기록에 남지 않아서 `schedule_fate` 집계가 사용자 행동만 담습니다.
- 마이그레이션 끝의 자기검증 블록이 생성, 옮기기, 삭제, 규칙 수정, 크론 재실행, 변경 기록, 멈춤, 규칙 삭제를 확인한 뒤 테스트 행을 지웁니다.

### 단점 / 제약

- 회차는 규칙을 만든 날과 크론이 돈 날에 한꺼번에 생깁니다. `schedule_fate`를 생성일 기준 코호트로 묶으면 그날에 몰리므로, 분석을 다시 켤 때 `is_recurring`으로 나눠 봐야 합니다.
- full 모드 수정과 같은 규칙의 회차 삭제가 동시에 일어나면 드물게 교착이 날 수 있습니다. PostgreSQL이 한쪽을 취소하므로 데이터는 맞게 남고, 웹에서 다시 저장하면 됩니다.
- `pg_restore` 전체 복원은 트리거를 데이터 뒤에 만들어서 문제없습니다. 데이터만 복원하면 회차 열을 넣는 INSERT가 guard 트리거에 막히므로 트리거를 끄고 넣어야 합니다.
- 규칙이 쓰는 카테고리는 지울 수 없습니다.

### 후속 작업

- 반복 일정 폼, 카드의 반복 표시, 회차 하나 또는 이후 전체 고치기, 카테고리 삭제 안내 문구는 반복 일정 화면 작업에서 다룹니다.

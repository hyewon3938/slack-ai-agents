# 일정 관리 (Schedule)

## DB 스키마

```sql
-- 일정
schedules:
  id SERIAL PK,
  user_id INTEGER,
  title TEXT,
  date DATE,                -- NULL이면 백로그
  end_date DATE,            -- 기간 일정용
  status TEXT,              -- 'todo' | 'in-progress' | 'done' | 'cancelled'
  category_id INTEGER       -- FK → categories.id, ON DELETE RESTRICT (NULL 가능)
                            --   하위 카테고리에 직접 매핑되며, 부모는 categories.parent_id로 추적
  memo TEXT,
  important BOOLEAN DEFAULT false,
  start_time TIME,          -- 선택 입력. 여러 날 일정이면 첫날의 시각 (#697)
  end_time TIME,            -- 선택 입력. start_time이 있을 때만 (CHECK). 여러 날 일정이면 마지막 날의 시각
  created_at TIMESTAMPTZ

-- 카테고리 (계층은 parent_id로 표현)
categories:
  id SERIAL PK,
  user_id INTEGER,
  name TEXT UNIQUE,
  color TEXT,          -- 프리셋명('violet','amber'...) 또는 hex('#ddd6fe')
  type TEXT,           -- 'task' (할일) | 'event' (일정/약속). 하위는 NULL이면 상위 type 상속
  sort_order INTEGER,
  parent_id INTEGER    -- FK → categories.id. 최상위면 NULL
```

### 카테고리 깊이 규칙

- 카테고리는 상위와 하위 두 단계까지만 둔다. 하위 카테고리 아래에는 새 카테고리를 만들 수 없다.
- `POST /api/categories`에 하위 카테고리를 `parent_id`로 보내면 400을 돌려준다. 본인 카테고리가 아닌 상위를 보내도 400이다.
- `PATCH /api/categories/[id]`로는 상위 카테고리를 바꿀 수 없다. 이름·색·유형·정렬 순서만 수정 대상이고, 보낸 `parent_id`는 무시한다.

### FK 마이그레이션 (2026-05-13, #394)

- 이전 스키마: `schedules.category TEXT` + `schedules.subcategory TEXT` (rename 시 데이터 연결 끊김)
- 신규 스키마: `schedules.category_id INTEGER FK` (단일 컬럼, `parent_id`로 계층화)
- 설계 판단: [ADR-0013](../adr/0013-schedule-category-fk-migration.md)

### 카테고리 JOIN 패턴 (필수)

일정 표시·그룹화·필터링은 모두 아래 JOIN을 통해 카테고리 이름/타입을 얻는다:

```sql
SELECT s.*,
       s.category_id,
       c.name AS category_name,
       COALESCE(c.type, p.type) AS category_type,   -- 하위에 type 없으면 상위 상속
       COALESCE(p.name, c.name) AS top_category_name -- 그룹화 기준은 항상 최상위
FROM schedules s
LEFT JOIN categories c ON c.id = s.category_id
LEFT JOIN categories p ON p.id = c.parent_id
WHERE s.user_id = $1 AND ...
ORDER BY
  CASE WHEN COALESCE(c.type, p.type) = 'event' THEN 0 ELSE 1 END,
  COALESCE(p.name, c.name) NULLS LAST,
  c.name NULLS LAST,
  CASE s.status WHEN 'done' THEN 1 WHEN 'in-progress' THEN 2 WHEN 'todo' THEN 3 END,
  s.title;
```

### 카테고리 ID 결정 (INSERT 시)

- 이름이 아닌 ID 사용: `INSERT INTO schedules (..., category_id) SELECT ..., id FROM categories WHERE name = ? AND user_id = ? LIMIT 1`
- 사용자가 하위 카테고리 이름을 말하면 그 하위 ID 사용. 매칭 안 되면 상위 카테고리 ID로 fallback.
- 카테고리가 애매하면 `category_id NULL`로 INSERT 가능.

## API 엔드포인트

| Method | Path | 설명 |
|--------|------|------|
| GET | `/api/schedules?from=&to=` | 날짜 범위 일정 조회 (캘린더용) |
| GET | `/api/schedules?overdue=true` | 밀린 일 조회, 행마다 뒤로 미룬 횟수 `postpone_count`를 붙인다 |
| PATCH | `/api/schedules/bulk` | 여러 일정의 날짜·끝 날짜·상태를 한 번에 바꾼다 (밀린 일 묶음 적용과 되돌리기, 한 번에 200개까지) |
| POST | `/api/schedules` | 일정 생성 |
| PATCH | `/api/schedules/[id]` | 일정 수정 (부분 업데이트) |
| DELETE | `/api/schedules/[id]` | 일정 삭제 (body로 사유 전달 — 삭제 후 tombstone enrichment) |
| GET | `/api/categories` | 카테고리 목록 조회 |
| POST | `/api/categories` | 카테고리 생성 |
| PATCH | `/api/categories/[id]` | 카테고리 수정 |
| DELETE | `/api/categories/[id]` | 카테고리 삭제 (일정이나 반복 규칙이 쓰고 있으면 409) |
| PUT | `/api/categories/reorder` | 카테고리 순서 일괄 변경 |
| GET | `/api/schedule-recurrences` | 반복 규칙 목록 (카드 반복 표시와 회차 수정 폼용) |
| POST | `/api/schedule-recurrences` | 반복 규칙 생성 (회차는 DB 트리거가 생성) |
| GET | `/api/schedule-recurrences/[id]` | 반복 규칙 하나 조회 |
| PATCH | `/api/schedule-recurrences/[id]` | 반복 규칙 수정, 반복 끝내기와 다시 시작(`paused`) |

## 웹 컴포넌트 구조

```
features/schedule/
├── components/
│   ├── calendar-header.tsx     # 뷰 전환(월/주/일) + 날짜 네비게이션 + 밀린 일 버튼
│   ├── calendar-header-title.tsx # 보기별 헤더 제목과 보이는 범위의 완료 수
│   ├── calendar-side-panels.tsx # 데스크톱 오른쪽 패널과 폰 바텀시트 (날짜 상세·밀린 일)
│   ├── overdue-panel.tsx       # 밀린 일 목록과 여러 개 고르기
│   ├── overdue-item-row.tsx    # 밀린 일 한 줄 (미룬 횟수 표시, 반복 회차 수)
│   ├── overdue-action-bar.tsx  # 선택 수와 오늘·내일·날짜·백로그·취소 버튼
│   ├── overdue-date-picker.tsx # 밀린 일을 옮길 날짜 고르는 창
│   ├── overdue-toast.tsx       # 밀린 일 묶음 적용 결과 토스트 (되돌리기 버튼 포함)
│   ├── filter-popover.tsx      # 상태·카테고리 필터 팝오버 (헤더의 필터 버튼)
│   ├── month-view.tsx          # 월간 캘린더 뷰
│   ├── week-view.tsx           # 주간 캘린더 뷰
│   ├── day-view.tsx            # 일간 상세 뷰
│   ├── day-detail-panel.tsx    # 날짜 선택 시 상세 패널
│   ├── dnd-calendar.tsx        # @dnd-kit 기반 드래그앤드롭 캘린더
│   ├── draggable-card.tsx      # 드래그 가능한 일정 카드
│   ├── droppable-day.tsx       # 드롭 영역 (날짜 셀)
│   ├── schedule-card.tsx       # 일정 카드 UI
│   ├── schedule-form.tsx       # 일정 생성/수정 폼 (모달), 반복 추가와 회차 수정 포함
│   ├── recurrence-fields.tsx   # 반복 종류·요일 입력, 바꿀 범위 창, 반복 끝내기 창
│   ├── recurrence-context.tsx  # 반복 규칙 목록 Provider와 반복 아이콘
│   ├── delete-reason-modal.tsx # 삭제 사유 선택 모달 (삭제 확인 단일 지점)
│   ├── move-toast.tsx          # 일정 이동·되돌리기 결과 토스트 (되돌리기 버튼 포함)
│   ├── status-badge.tsx        # 상태 뱃지 컴포넌트
│   ├── saju-pillar-label.tsx   # 사주 일주 라벨 (월/주 뷰 공용)
│   └── action-menu.tsx         # 일정 컨텍스트 메뉴 (수정/중요/미루기/백로그/취소/삭제)
├── hooks/
│   ├── use-schedules.ts        # 일정 조회·폴링 + CRUD, 아래 훅 3개를 묶어 반환
│   ├── use-calendar-navigation.ts # 보기 방식·기준 날짜·선택 날짜, 조회 범위 계산
│   ├── use-schedule-filters.ts # 카테고리·상태 필터와 필터 적용 목록
│   ├── use-schedule-moves.ts   # 날짜 이동, 되돌리기 기록, 결과 토스트
│   ├── use-recurrence-actions.ts # 반복 규칙 만들기, 회차 저장 요청 결정, 반복 끝내기·다시 시작
│   ├── use-overdue.ts          # 밀린 일 조회, 패널 열림, 묶음 적용과 되돌리기
│   ├── use-backlog.ts          # 백로그(날짜 미지정) 일정 관리
│   ├── use-backlog-list.ts     # 일간 뷰 옆 백로그 목록과 이 날로 지정
│   └── use-undo-shortcut.ts    # Ctrl+Z / Cmd+Z 되돌리기 단축키
└── lib/
    ├── types.ts                # ScheduleRow, ScheduleStatus, 정렬 함수
    ├── queries.ts              # 서버 사이드 DB 쿼리 (query, queryOne)
    ├── calendar-utils.ts       # 캘린더 유틸 (WEEK_START 등)
    ├── date-move.ts            # 드래그 결과 날짜 범위 계산 (이동·양쪽 핸들 조절)
    ├── overdue.ts              # 밀린 일 판정, 반복 회차 묶기, 묶음 변경 목록 만들기와 요청 검증
    ├── delete-reasons.ts       # 삭제 사유 고정 어휘 5종 (코드·라벨, 마이그 106 CHECK와 동기)
    └── __tests__/              # 테스트
```

## 핵심 로직

### 상태 머신
`todo` -> `in-progress` -> `done` / `cancelled`

정렬 순서: `in-progress`(0) > `todo`(1) > `done`(2) > `cancelled`(3)

### 카테고리 색상 시스템
- 프리셋: `PRESET_COLORS` (violet, amber, rose, emerald, sky, blue, orange, pink, teal, indigo, gray)
- 커스텀 hex 지원
- `getCategoryVars()`: 프리셋명이나 hex를 받아 HSL 색상과 채도를 `--cat-h`, `--cat-s` CSS 변수로 반환한다. 채도는 40%를 넘지 않게 줄이고, gray는 4%로 고정한다
- 요소에 `.cat-color` 클래스와 이 변수를 함께 달면 `globals.css`의 식이 라이트·다크에 맞는 배경, 글자, 점 색을 계산하고, 화면에서는 `bg-cat`, `text-cat-fg`, `bg-cat-bar` 유틸리티로 쓴다. 식과 값은 [docs/design-system.md](../design-system.md) 「카테고리 색」에 있다

### 정렬 우선순위 (compareSchedulePriority)
1. event 타입 최상위 (categories.type = 'event')
2. 기간 일정 (end_date 있음) 우선
3. 활성 상태 (in-progress/todo) > 완료/취소
4. 시각 있는 하루 일정을 시작 시각 오름차순으로 먼저 (`compareByStartTime`, #697)
5. 중요 일정 (important=true) 우선
6. 상태 순서 (in-progress > todo > done > cancelled)
7. 카테고리 sort_order

### 드래그앤드롭
- `@dnd-kit` 기반, `draggable-card.tsx` + `droppable-day.tsx` 조합
- 카드를 끌어 옮기면 기간을 유지한 채 시작일과 종료일을 함께 옮기고, 카드 양쪽 핸들을 끌면 시작일이나 종료일만 바꾼다
- 새 날짜 범위는 `date-move.ts`의 `computeDragResult`가 계산하고, `use-schedule-moves.ts`의 `handleMove`가 `date`와 `end_date`를 PATCH 1회로 저장한다. 화면을 먼저 바꾸고 저장에 실패하면 그 일정만 원래 범위로 돌린다
- 하루 미루기와 백로그로 보내기도 `handleMove`로 저장해서 되돌리기 기록에 함께 남는다

### 이동 되돌리기
- 최근 이동 20건까지 기록해 두고, Ctrl+Z(macOS는 Cmd+Z)나 토스트의 되돌리기 버튼을 누를 때마다 가장 최근 이동부터 하나씩 이전 날짜 범위로 되돌린다
- 입력칸에 포커스가 있거나 모달이 열려 있으면 단축키는 브라우저 기본 동작에 맡긴다
- 이동하거나 되돌린 직후 화면 아래 토스트가 일정 이름과 바뀐 날짜 범위를 5초 동안 보여준다
- 기록은 캘린더 화면의 메모리에만 두고, 새로고침하면 비운다

### 캘린더 뷰
- 3가지 뷰: month / week / day
- 초기 뷰: 모바일(< 768px) = day, 데스크톱 = week
- 주간 뷰 여러 날 할 일 막대: 높이가 76px로 고정이라 `ScheduleCard`에 `spanCols`를 넘기면 제목을 한 줄 말줄임으로 줄이고, 메모와 더보기를 그리지 않고, 카드 밖으로 나가는 내용을 자른다. 메모는 막대를 눌러 여는 상세 화면에서 본다. 하루짜리 카드와 월간·일간 뷰, 폰 주간 목록의 카드는 메모를 그대로 보여 준다
- 일간 뷰 바탕색: 데스크톱(`md` 이상)에서만 내용 영역을 `surface`로 칠한다. 폰에서는 바깥 레이아웃이 flex가 아니라 내용 영역이 내용 높이만큼만 칠해져 아래에 셸 바탕색과의 경계가 생기므로, 셸 바탕색을 그대로 쓴다
- 15초 폴링 (탭 활성 시), 탭 복귀 시 날짜 갱신
- 사주 일주 표시 (2026-05-26 #427, 월간 뷰 확장 2026-07-03): 월·주·일 모든 뷰 날짜 셀에 일주(천간+지지) 한자+한글 병기
  - 계산: `web/src/lib/saju.ts` `getDayPillar(dateStr)` — 봇 `src/shared/saju/pillars.ts`의 복제본 (순수 함수, \~50줄). 동기화 책임은 [ADR-0021](../adr/0021-web-shared-saju-code-duplication.md)
  - 표시 형식: `庚子 경자` (한자 `font-medium` + 한글)
    - 주·일 뷰: `text-[11px]` + `flex-wrap`(좁아지면 두 줄 자동 분리)
    - 월간 뷰: `compact` 모드 — `text-[9px] sm:text-[10px]` + `whitespace-nowrap`(한 줄 고정). 좁은 모바일 셀에서 헤더 높이를 예측 가능하게 유지해 스패닝 바와 겹치지 않게
  - 적용 위치: `month-view.tsx` 날짜 셀(숫자 오른쪽) + `week-view.tsx` 데스크탑 grid 셀·모바일 리스트 카드 + `day-view.tsx` 헤더 옆(`PillarBox` 테두리 상자)
  - 색상: 오늘은 `text-text`에 굵은 한자, 그 외는 `text-text-muted`, 이번 달이 아닌 날(월간 뷰)은 불투명도 40%
  - 컴포넌트: `SajuPillarLabel` (`saju-pillar-label.tsx`) — 월·주 뷰 공용. `today`/`dimmed`/`compact`/`align` prop으로 뷰별 변형. day-view는 헤더용 `PillarBox` 사용
  - 월간 뷰는 날짜 숫자와 일주 라벨을 한 줄에 두고, 여러 날 일정 막대를 그 아래 `BAR_TOP`(36px)부터 놓는다

### 필터링
- 캘린더 헤더의 필터 버튼이 `filter-popover.tsx` 팝오버를 연다. 폰에서는 버튼이 아이콘만 남고, 고른 조건 수를 배지로 보여 준다
- 카테고리 필터 (상위 + 하위 카테고리, 상위를 해제하면 그 아래 하위 선택도 지움)
- 상태 필터 (todo/in-progress/done/cancelled)
- 필터 상태와 적용 목록은 `use-schedule-filters.ts`가 맡고, 월·주·일 뷰에 모두 적용한다
- Optimistic update: 상태 변경, 중요 토글 시 즉시 UI 반영

### 상태 바꾸기와 취소
- 카드 체크박스는 할 일, 진행 중, 완료, 다시 할 일 순서로 바꾼다
- 취소는 더보기 메뉴의 취소하기로 고르고, 취소한 일정은 같은 메뉴의 취소 해제로 `todo`로 되돌린다
- 일간 뷰와 폰 날짜 머리의 완료 수(`countDayTasks`)는 취소한 할 일을 분모에서 빼고 센다

### 백로그
- `date IS NULL`인 일정
- 별도 `use-backlog.ts` 훅으로 관리
- 백로그에서 날짜 지정으로 이동 가능, 반대도 가능 (`handleMoveToBacklog`)

### 밀린 일정 (overdue)
- 정의: `status='todo'`이고 날짜가 있으며 끝난 날(`COALESCE(end_date, date)`)이 KST 오늘보다 앞인 **task 타입** 일정. 여러 날 일정은 마지막 날이 지나야 밀린 일이 된다
- event 타입(약속·여행·정보 등)은 완료 체크 대상이 아니라 `status='todo'`로 영구 잔존 → 날짜만 과거로 밀려 무한 카운트됨. 따라서 밀린 일정 집계에서 제외
- `category_type`은 child 우선(`c.type`), 없으면 parent(`p.type`), 둘 다 없으면 `'task'` (`COALESCE(c.type, p.type, 'task') = 'task'`)
- 같은 반복 규칙의 밀린 회차는 한 줄로 묶어 1개로 센다. 매일 반복을 며칠 놓쳐도 할 일 하나를 놓친 것으로 보여 주려는 것이다
- **봇**: `src/shared/life/queries-schedule.ts`의 `countOverdueTasks(today, userId)` 하나로 센다. 아침 크론 잔소리(insights `detectOverdue`)와 일정 맥락(`queryScheduleContext`)이 이 함수를 같이 쓴다
- **웹**: 같은 조건을 `lib/queries.ts`의 `queryOverdueSchedules`(밀린 일 조회)와 `lib/overdue.ts`의 `isOverdueSchedule`(카드의 밀린 일 표시)에 적어 두었고, 반복 회차 묶기는 `groupOverdue`가 한다. 봇 요약의 개수와 웹 밀린 일 버튼의 개수가 같아야 한다

## 메뉴 구조와 디자인 토큰 (#675)

웹 대시보드의 메뉴는 `web/src/lib/sections.ts`의 섹션 목록에서 만들고, 지금은 일정 섹션만 켜 두었습니다. 생활과 지출 섹션은 메뉴에서만 빠지고, `/life`·`/budget` 아래 주소를 직접 열면 화면이 그대로 열립니다([ADR-0070](../adr/0070-section-config-menu.md)).

- 데스크톱: 왼쪽 사이드바에 일정 섹션의 캘린더, 백로그, 카테고리를 나열하고 아래에 로그아웃을 둡니다. 사이드바는 접을 수 있고, 접힘 상태는 브라우저 localStorage `sidebar-collapsed`에 저장하며 저장된 값이 없으면 펼친 상태로 시작합니다.
- 폰: 켜진 섹션이 일정 하나라서 하단 탭에 캘린더, 백로그, 카테고리, 설정 4개를 둡니다. 설정을 누르면 바텀시트로 화면 테마 선택과 로그아웃을 보여 줍니다.
- 앱 셸은 `web/src/components/ui/app-shell.tsx`이고, `web/src/app/schedules/layout.tsx`가 일정 화면 전체를 이 셸로 감쌉니다.

색, 그림자, 모서리는 `web/src/app/globals.css`의 디자인 토큰으로 쓰고, 토큰 이름과 값은 [docs/design-system.md](../design-system.md)에 있습니다. 다크 모드는 섹션 설정의 `darkMode`가 켜진 곳에서만 운영체제 설정을 따릅니다. 일정 섹션은 캘린더, 백로그, 카테고리 관리 화면을 모두 토큰으로 옮겨서 섹션 단위로 켜 두었고, 앱 셸 밖에 있는 로그인 화면은 페이지 요소에 `data-theme="auto"`를 직접 달아 같은 설정을 따릅니다([ADR-0069](../adr/0069-design-tokens-and-section-dark-mode.md), [ADR-0071](../adr/0071-page-level-dark-mode.md)).

### 화면 테마 선택 (#701)

다크를 켠 화면과 로그인 화면에서는 시스템 설정, 라이트, 다크 가운데 하나를 고를 수 있습니다([ADR-0072](../adr/0072-in-app-theme-choice.md)). 데스크톱은 사이드바 아래쪽 로그아웃 위, 폰은 설정 바텀시트, 로그인 화면은 오른쪽 위에 고르는 세그먼트가 있습니다.

- 고른 값은 브라우저 localStorage `color-scheme`에 `light`나 `dark`로 저장하고, 시스템 설정을 고르면 이 키를 지웁니다. 기기와 브라우저마다 따로 기억합니다.
- 루트 레이아웃 `<head>`의 인라인 스크립트(`web/src/lib/theme.ts`의 `THEME_INIT_SCRIPT`)가 첫 화면 전에 `<html data-color-scheme>`을 적고, 저장값이 없으면 운영체제 설정이 바뀔 때 다시 적습니다. 다른 탭에서 고르면 `storage` 이벤트로 받아 지금 탭도 바꿉니다.
- 고르는 화면은 `web/src/components/ui/theme-choice.tsx`, 판정 함수는 `web/src/lib/theme.ts`에 있습니다.
- 생활·지출처럼 다크를 켜지 않은 화면은 저장값과 상관없이 라이트로 보이고, 사이드바의 테마 선택을 숨깁니다.

## 생활 방식 맞춤 재설계 (#696)

설계는 [lifestyle-fit-redesign.md](../design-notebook/lifestyle-fit-redesign.md)에 있다.

### 시작·끝 시각

일정마다 시작 시각과 끝 시각을 선택해서 넣을 수 있고, 시각 없이 저장하는 일정은 지금처럼 날짜만 갖는다([#697](https://github.com/hyewon3938/slack-ai-agents/issues/697)).

- **저장**: 마이그레이션 111이 `schedules`에 `start_time`, `end_time` TIME 열을 더한다. 끝 시각은 시작 시각이 있을 때만 넣을 수 있도록 CHECK 제약을 두었다. 여러 날 일정이면 시작 시각은 첫날, 끝 시각은 마지막 날의 시각이라서, 하루 일정의 끝 시각이 시작 시각보다 앞서는지는 폼에서 확인한다. 조회는 `to_char(..., 'HH24:MI')`로 `14:00` 꼴 문자열을 돌려준다.
- **API**: POST와 PATCH가 `start_time`, `end_time`을 받는다. `validateScheduleTimes`가 보낸 칸이 null이나 24시간 `HH:MM`인지 확인하고, 시작 시각을 비우면서 끝 시각만 보낸 요청은 400으로 돌려준다. PATCH는 끝 시각을 시작 시각과 함께 받고, 시작 시각만 null로 보내면 끝 시각도 함께 지운다. 폼은 두 칸을 항상 같이 보낸다.
- **폼**: 종료일 추가 옆의 시각 추가를 누르면 시작 시각과 선택 입력인 끝 시각 칸이 나온다. 하루 일정에서 끝 시각이 시작 시각보다 앞이면 저장하지 않고, 종료일이 있을 때는 시각 기준이 첫날과 마지막 날이라는 안내를 보여 준다. 시각 제거를 누르면 두 칸을 null로 저장한다.
- **표시**: 하루 일정은 카드 제목 앞에 `14:00` 또는 `14:00-15:30`을 붙인다. 여러 날 일정은 날짜 범위에 `12/22 09:00 - 12/24 18:00`처럼 시각을 함께 쓴다. 월간 뷰 칩은 시작 시각만 붙이고, 폰 월간 뷰에서는 칸이 좁아 숨긴다.
- **정렬**: 주간·월간 뷰와 날짜 상세 패널은 `compareSchedulePriority`의 4번 기준으로 시각 있는 일정을 먼저 둔다. 폰 일간 뷰는 섹션 구조를 그대로 두고, 섹션마다 활성 일정 안에서 시각 있는 일정을 시작 시각 순으로 먼저 둔다. 여러 날 일정의 시각은 첫날 기준이라 날마다 정렬에는 쓰지 않는다.
- **이동**: 드래그와 백로그 이동은 날짜만 바꾸고 시각은 그대로 둔다.
- **봇**: #life 에이전트 프롬프트의 스키마 줄에 두 열을 적어서, 봇이 SQL로 시각을 읽고 쓸 수 있다. 아침 알림 같은 크론 문구는 시각을 쓰지 않는다.

### 반복 일정

매일, 평일, 매주 정한 요일, 매달 정한 날에 하는 일을 규칙 하나로 저장하고, 회차는 평범한 `schedules` 행으로 미리 만들어 둔다([#698](https://github.com/hyewon3938/slack-ai-agents/issues/698), [ADR-0073](../adr/0073-schedule-recurrence-occurrences.md)). 회차를 만드는 범위는 KST 오늘이 속한 달의 다음 달 말일까지다.

- **저장**: 마이그레이션 112가 규칙 표 `schedule_recurrences`를 만든다. 제목, 카테고리, 메모, 중요, 시작·끝 시각 같은 일정 내용과 함께 `kind`(daily, weekdays, weekly, monthly), 요일 목록 `weekdays`(0=일), 매달 날짜 `month_day`, 시작일, 멈춤 여부, 다시 만들지 않을 날짜 `skip_dates`, 회차를 만든 마지막 날 `generated_until`을 둔다. 매달 31일처럼 그 달에 없는 날은 말일에 만든다.
- **회차 표시**: `schedules`에 `recurrence_id`, `occurrence_date`, `occurrence_touched` 열을 더했다. 회차가 아닌 일정은 NULL, NULL, false이고, `(recurrence_id, occurrence_date)` 부분 유니크 인덱스로 같은 날 회차가 두 번 생기지 않게 했다. 회차를 만드는 INSERT는 `ON CONFLICT DO NOTHING`이라 다시 돌려도 결과가 같다.
- **생성과 수정**: 규칙을 만들거나 규칙 열을 바꾸면 트리거가 `fill_schedule_recurrence(id, true)`를 부른다. 오늘부터 범위 끝까지 규칙에서 빠진 날짜의 회차는 지우고, 남는 회차는 id를 유지한 채 새 내용으로 고치고, 빈 날짜에는 회차를 넣는다. 사용자가 손댄 회차는 그대로 둔다. 멈춘 규칙은 손대지 않은 미래 회차를 지우고 새로 만들지 않는다.
- **손댄 회차**: 회차의 제목, 날짜, 끝 날짜, 상태, 카테고리, 메모, 중요, 시작·끝 시각 가운데 하나라도 바꾸면 `guard_schedule_occurrence` 트리거가 `occurrence_touched`를 true로 바꾼다. 같은 트리거가 회차 열 3개를 직접 넣거나 바꾸는 문장을 오류로 막는다.
- **회차 삭제**: 회차를 지우면 `skip_deleted_schedule_occurrence` 트리거가 그 날짜를 규칙의 `skip_dates`에 넣어 다시 만들지 않는다. 오늘 이후 날짜만 넣고, 지난 날짜는 다음 생성 때 정리한다. 봇 역할에는 규칙 표 권한이 없어서 이 트리거는 SECURITY DEFINER로 돈다.
- **규칙 삭제**: 규칙을 지우면 손대지 않은 미래 회차는 함께 지우고, 지난 회차와 손댄 회차는 회차 열을 비워 일반 일정으로 남긴다.
- **변경 기록**: 회차를 만들고 고치고 지우는 시스템 작업은 `schedule_changes`에 남기지 않는다. fill 함수가 `SET app.recurrence_sync = 'on'`으로 돌고, 두 기록 함수는 이 값이 `'on'`일 때 건너뛴다. 사용자가 회차를 옮기거나 지우면 다른 일정처럼 기록된다.
- **밤 크론**: 봇 서버가 매일 00:10 KST에 `fill_all_schedule_recurrences()`를 불러 `generated_until` 다음 날부터 범위 끝까지 새 회차만 넣는다([scheduler.ts](../../src/cron/life/scheduler.ts)의 `RECURRENCE_FILL_CRON`). DB의 알림 슬롯과 따로 코드에 고정 등록했고, 실패하면 오류 로그만 남긴다.
- **봇**: #life 에이전트는 회차를 다른 일정처럼 옮기고 끝내고 지울 수 있다. 규칙 표는 권한 목록에서 `NONE`이라 읽을 수도 없고, 규칙을 만들거나 바꾸는 요청은 웹 일정 화면으로 안내한다.
- **카테고리**: 규칙이 쓰는 카테고리는 `ON DELETE RESTRICT`로 지울 수 없다. 카테고리 삭제 API는 지우기 전에 그 카테고리를 쓰는 반복 규칙과 일정 수를 세어, 하나라도 있으면 몇 개가 쓰고 있는지 409로 알려 주고 웹은 그 문구를 그대로 띄운다.
- **반복 만들기 화면**: 새 일정 폼에서 날짜를 고르면 `+ 반복 추가`가 보이고, 누르면 반복 종류 4가지와 매주 요일 버튼, 규칙 요약이 나온다([#708](https://github.com/hyewon3938/slack-ai-agents/issues/708)). 반복을 켜면 날짜 칸이 시작일이 되고 끝 날짜와 상태 칸은 숨긴다. 매달 반복은 시작일의 날짜를 매달 날짜로 쓴다. 시작일이 지난 날짜면 회차는 오늘부터 생긴다고 안내한다. 저장하면 `POST /api/schedule-recurrences`로 규칙만 만들고 회차는 DB 트리거가 만든다. 백로그 폼에서는 반복을 만들 수 없다.
- **회차 표시**: 일정 카드는 배지 줄에 반복 아이콘과 규칙 글자(매주 월·수)를, 월간 칩은 제목 앞에 작은 아이콘을, 주간 막대는 오른쪽 끝에 아이콘을 보여 준다. 멈춘 규칙의 회차는 끝난 반복으로 표시한다. `use-schedules`가 일정과 함께 규칙 목록을 불러 `RecurrenceProvider`로 내려 준다.
- **회차 고치기**: 회차 수정 폼 머리 줄에 규칙과 회차 날짜가 보이고, 반복 설정을 열어 규칙을 바꿀 수 있다. 제목, 카테고리, 시각, 메모, 중요 가운데 하나라도 바꾸면 이 일정만과 앞으로 모든 반복 중에 고르는 창이 뜨고, 날짜와 상태만 바꾸거나 끝난 반복의 회차를 고치면 묻지 않고 그 회차만 고친다. 보낼 요청은 `planOccurrenceSave`가 정한다. 이 일정만이면 일정 PATCH를 보내 손댄 회차가 되고, 앞으로 모든 반복이면 규칙 PATCH에 바꾼 열만 넣어 오늘 이후 손대지 않은 회차를 DB가 맞추게 한다. 편집 중인 회차가 이미 손댄 회차이거나 지난 날짜면 규칙을 바꿔도 그 회차는 그대로라서 일정 PATCH도 함께 보낸다. 이런 회차는 규칙과 값이 다를 수 있어서, 바꾸지 않은 열을 규칙에 보내지 않는다. 시각은 시작과 끝 중 하나만 바뀌어도 둘 다 보낸다.
- **반복 끝내기와 다시 시작**: 회차 수정 폼 아래의 반복 끝내기는 규칙의 `paused`를 true로 바꾼다. 오늘 이후 손대지 않은 회차는 트리거가 지우고 지난 회차는 남는다. 끝난 반복의 회차를 열면 머리 줄의 다시 시작으로 `paused`를 false로 되돌린다. 규칙 행을 지우는 화면은 두지 않았다.
- **회차 삭제와 미루기**: 회차를 지울 때는 삭제 사유 창 맨 위에 이 날짜 회차만 지운다는 안내를 보여 준다. 매일 반복 회차를 미루면 다른 일정처럼 하루 미루고, 다음 날 같은 제목의 회차가 2개가 되어도 그대로 둔다.

### 밀린 일 패널

캘린더 헤더의 밀린 일 버튼으로 지난 할 일을 모아 보고, 여러 개를 골라 한 번에 옮기거나 취소한다([#711](https://github.com/hyewon3938/slack-ai-agents/issues/711)). 밀린 일의 정의와 반복 회차 묶기는 위 밀린 일정 절과 같다.

- **버튼**: 월·주·일 보기 모두 헤더에 시계 아이콘과 개수를 보여 주고, 밀린 일이 없으면 숨긴다. 데스크톱은 화면 폭이 `xl` 이상일 때만 밀린 일 글자를 붙이고, 폰은 아이콘과 숫자만 보여 준다. 폰 헤더는 버튼이 들어가 좁아서 올해 날짜면 제목에서 연도를 뺀다.
- **열기**: 데스크톱은 캘린더 오른쪽 패널, 폰은 공용 `BottomSheet`로 연다. 날짜 상세 패널과 같은 자리를 쓰고, 밀린 일 패널이 열려 있으면 그쪽을 먼저 보여 준다. 패널을 연 채로 월·주·일 보기를 바꿔도 패널은 그대로 둔다.
- **목록**: 끝난 날이 이른 순서로 늘어놓고, 줄마다 카테고리, 날짜나 기간, 며칠 지났는지를 보여 준다. 반복 회차는 마지막 회차를 보여 주고 앞에 놓친 회차 수를 함께 적는다. 뒤로 미룬 횟수가 3번 이상(`POSTPONE_MARK_THRESHOLD`)이면 미룬 횟수 표시를 단다.
- **미룬 횟수**: `schedule_changes`의 `date_changed` 행 가운데 바꾼 뒤 날짜가 바꾸기 전 날짜보다 뒤인 행을 센다. 앞으로 당긴 변경과 백로그를 오간 변경은 세지 않는다.
- **고르기와 동작**: 줄을 눌러 고르고 전체 선택으로 한 번에 고를 수 있다. 동작은 오늘, 내일, 날짜 고르기, 백로그, 취소 5가지다. 날짜로 옮기면 시작 날짜를 그날로 바꾸고 여러 날 일정은 기간 길이를 유지하며, 상태는 `todo`로 둔다.
- **반복 회차**: 오늘·내일·날짜·백로그를 고르면 마지막 회차만 옮기고 앞 회차는 취소하고, 취소를 고르면 묶인 회차를 모두 취소한다. 앞 회차가 함께 취소될 때는 동작 막대 위에 몇 개가 함께 취소되는지 알린다.
- **적용과 되돌리기**: `buildOverdueUpdates`가 바꿀 행 목록과 바꾸기 전 값을 함께 만들고, `PATCH /api/schedules/bulk`로 한 번에 보낸다. API는 `parseBulkUpdates`로 id, 날짜, 끝 날짜, 상태를 검증한 뒤 로그인한 사용자의 일정만 바꾼다. 적용하면 5초 동안 결과 토스트를 띄우고, 되돌리기를 누르면 바꾸기 전 값을 같은 API로 다시 보낸다. 폰에서 바텀시트가 열려 있으면 토스트를 화면 위쪽에 띄워 동작 막대를 가리지 않게 했다.
- **갱신**: 캘린더 일정이 바뀔 때와 패널을 열 때 밀린 일을 다시 받고, 묶음을 적용한 뒤에는 캘린더 일정도 다시 받는다.
- **한계**: 날짜를 옮겼다가 되돌려도 미룬 횟수는 1 남는다. 매일 반복의 마지막 회차를 오늘로 옮기면 오늘 회차와 같은 제목의 일정이 2개가 될 수 있고, 이 경우는 그대로 둔다.

### 라이트·다크 전환

> TODO(`/build`): 구현 후 본문 채우기

## 관련 Slack 에이전트

- **채널**: #life
- **에이전트**: life 에이전트가 일정 CRUD 처리 (SQL 도구 기반)
  - SQL 도구는 전용 DB 역할로 실행된다. `schedules`는 조회·추가·수정·삭제를 할 수 있고, 반복 규칙 표 `schedule_recurrences`는 권한이 없으며, `schedule_changes`는 트리거가 남기는 이력 추가와 삭제 사유 컬럼(`delete_reason_category`, `delete_reason_text`) 수정만 할 수 있다. 권한 목록은 `src/shared/sql-tools/table-permissions.ts`에 있다.
- **크론**: 09:05 오늘 일정 알림 + 어제 리뷰
- **일정 표시 포맷** (Slack mrkdwn):
  - 카테고리별 그룹화, event 타입은 접두어 표시, task 타입은 상태 표시
  - 기간 일정은 날짜 범위 표시, 중요 표시는 제목 뒤 별표
- **일정 조회 3대 규칙**:
  1. 기간 일정 포함: `WHERE date = '날짜' OR (date <= '날짜' AND end_date >= '날짜')`
  2. 요일은 SQL로만: `EXTRACT(DOW FROM date)`
  3. 정렬: event 타입 상단 + 카테고리 내 상태 순

## 일정 변경 audit — 기록 경로 (#572, ADR-0054)

`schedule_changes` 테이블은 일정 날짜 변경·삭제를 남기는 **append-only 감사 로그**다. insight 도메인의 미룸/당김 신호가 outcome 메트릭으로 소비하므로(→ [insight.md](insight.md) §42) 기록의 완전성·정직성이 검증 신뢰성의 선행조건이다. 기록 주체·보존 정책·소비 관계를 [ADR-0054](../adr/0054-audit-net-displacement-and-trigger-writer.md)에서 결정. 마이그레이션 [100](../../db/migrations/100_audit_net_displacement.sql).

### 기록 주체 = DB 트리거 2종 (전 경로 단일 계기)

기록은 앱 코드가 아니라 `schedules` 테이블의 트리거가 한다 — 웹 PATCH·Slack 카드 버튼(내일로 미루기·오늘로 옮기기)·에이전트 `modify_db`(LLM 자유 SQL)·수동 psql까지 **모든 날짜 변경 경로가 단일 계기로 수렴**한다. 앱 레벨 writer로는 LLM 자유 SQL 경로를 구조적으로 커버할 수 없어(대화로 옮기면 구멍 재발) 트리거로 단일화했다. 027의 `updated_at` 자동 갱신 트리거와 같은 패턴의 두 번째 적용.

| 트리거 | 계기 | 기록 |
|--------|------|------|
| `record_schedule_date_change` | `AFTER UPDATE OF date` + `WHEN (OLD.date IS DISTINCT FROM NEW.date AND NEW.user_id IS NOT NULL)` | `change_type='date_changed'`, `before/after_value = {date}`, 생성시각 스냅샷 |
| `record_schedule_deletion` | `AFTER DELETE` + `WHEN (OLD.user_id IS NOT NULL)` | `change_type='deleted'` tombstone, `before_value = {date, status, category_id, recurrence_id}` |

- 반복 일정 회차를 만들고 지우는 시스템 작업은 두 함수 모두 기록하지 않는다. fill 함수가 `app.recurrence_sync`를 `'on'`으로 켜고 돌 때 건너뛰고, 사용자가 회차를 옮기거나 지운 것은 그대로 기록한다(마이그레이션 112, ADR-0073).
- `NEW.user_id IS NOT NULL` 가드: `schedules.user_id`가 nullable(016)이라 NOT NULL 컬럼 INSERT 실패로 본 UPDATE·DELETE까지 중단되는 사고 방지.
- `AFTER UPDATE OF date` 한정 — date 외 컬럼 UPDATE에는 트리거가 안 걸린다(`updated_at` 트리거와 공존, 실행 순서 무관).
- **웹 앱 수동 기록 제거**: `updateSchedule`의 `recordScheduleChanges`와 audit 전용 before 선조회를 삭제([web/.../queries.ts](../../web/src/features/schedule/lib/queries.ts)). 기록 주체가 트리거로 이관됐음을 코드 주석으로 명시. 배포 원자성 — 마이그레이션(트리거 생성)과 웹 코드 제거가 같은 배포로 도착, 이중 기록 구간은 순변위 계산에서 `(first, last)` 동일값 반복이라 결과 불변(무해).

### 보존 정책 — FK 제거(로그화) + tombstone

- `schedule_id`의 FK를 **제거**해 삭제 후에도 변경 이력이 `schedule_id` 그대로 남는다. "미루다 포기하고 지운 일정"이 미룸 데이터의 핵심 케이스인데 기존 `ON DELETE CASCADE`는 그걸 통째로 소멸시켰다. 무결성은 writer가 트리거뿐이라 유지.
- `ON DELETE SET NULL`은 기각([ADR-0054](../adr/0054-audit-net-displacement-and-trigger-writer.md) G) — 삭제 시 그 일정의 모든 audit 행이 NULL 한 그룹으로 뭉개져 (일정×하루) 순변위 그룹핑과 생성일 코호트 추적이 둘 다 붕괴.
- `schedule_created_at` 스냅샷 컬럼 — 30분 유예 판정이 `schedules` JOIN 없이 자립(삭제 후에도 유효).
- **원문 비저장**: 스냅샷·tombstone 모두 날짜·시각·id·상태·카테고리뿐, 일정 제목 등 원문은 저장하지 않는다(v2 헌장 ①). 삭제 시점 status로 "done 후 정리 삭제"와 "todo 채 포기 삭제"를 구분할 수 있다.

### `schedule_fate` view — 생성일 코호트 추적 기반 (#574 선행)

살아있는 일정 + 삭제 일정(tombstone) 합집합으로 일정 단위 궤적(생성일 코호트·카테고리·순미룸 일수·최종 상태/삭제)을 낸다. 한 번도 안 옮긴 채 완료된 일정도 포함해 생존 편향을 막는다. 가설·검증 레이어는 [#574](https://github.com/hyewon3938/slack-ai-agents/issues/574)에서 설계하고, 그 전에도 ad-hoc·주간 리뷰에서 소비 가능. 순변위 의미론·측정 정밀화 상세는 insight 도메인 [§42](insight.md) 참조. 마이그레이션 106부터 view 말미에 `delete_reason_category` 노출(살아있는 일정은 NULL) — 아래 삭제 사유 섹션 참조. 마이그레이션 112부터 맨 끝에 `is_recurring` 열을 더해 반복 일정 회차를 나눠 볼 수 있다. 회차는 규칙을 만든 날과 밤 크론이 돈 날에 몰려 생기므로 생성일 코호트를 볼 때 이 열로 나눈다.

### 삭제 사유 수집 (#590, ADR-0060)

삭제 tombstone에 "왜 지웠는지"를 담는다. 마이그레이션 [106](../../db/migrations/106_schedule_delete_reason.sql), 설계 근거 [ADR-0060](../adr/0060-schedule-delete-reason-capture.md).

**컬럼 2개** (둘 다 `change_type='deleted'` 행에서만 허용, CHECK 강제):

- `delete_reason_category TEXT` — 고정 어휘 5종 CHECK. 웹 상수 [delete-reasons.ts](../../web/src/features/schedule/lib/delete-reasons.ts)와 동기.
- `delete_reason_text TEXT` — 자유 텍스트. `other`면 필수, 그 외 선택(수집 규약). **사용자 원문이라 검증·발굴·제안 LLM 입력 금지**(v2 헌장 ①) — 신호화는 category만 (insight [§46](insight.md)).

**사유 어휘 5종**:

| 코드 | 라벨 | 의미 |
|------|------|------|
| `mistake` | 실수로 만든 일정 | 오기입·중복 생성 교정 (통계에선 노이즈로 취급) |
| `changed_mind` | 하기 싫어졌거나 마음이 바뀜 | 내적 취소 — `audit_cancel_changed_mind` 신호의 대상 |
| `external` | 상대방·외부 사정으로 취소됨 | 외생 취소 |
| `rescheduled` | 다른 날짜·일정으로 대체함 | 삭제 후 재생성·대체 |
| `other` | 기타 | 자유 텍스트 필수 |

**기록 규약** — 행 생성은 트리거 단일 계기 그대로(ADR-0054 불변), 사유는 삭제 직후 앱이 **fill-NULL-only UPDATE 1회 enrichment** (`WHERE ... AND delete_reason_category IS NULL`, 최신 tombstone 대상). append-only 로그에 허용하는 유일한 예외이며 트리거가 쓴 필드는 불변.

**경로별 커버리지**:

| 경로 | 수집 방식 |
|------|----------|
| 웹 삭제 (액션 메뉴·수정 폼) | `DeleteReasonModal`(라디오 5종 + 텍스트)이 **유일한 삭제 확인 지점** — 기존 중복 confirm 제거. DELETE API body(`reason_category`/`reason_text`)로 전달 → API가 삭제 후 `recordDeleteReason` enrichment |
| Slack 에이전트 자연어 | 프롬프트 지침([prompt.ts](../../src/agents/life/prompt.ts) 일정/백로그 규칙)으로 대화에서 사유 수집 후 동일 UPDATE. 사용자가 안 주면 미기록 진행 |
| Slack 오버플로우 버튼 | 미기록(NULL) — 빠른 액션 특성상 수용, 한계로 명시 |

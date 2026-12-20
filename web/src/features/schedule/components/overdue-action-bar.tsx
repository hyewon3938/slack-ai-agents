'use client';

const ACT_BTN =
  'rounded-[8px] border py-[7px] text-center text-[12.5px] whitespace-nowrap transition disabled:opacity-40';
const ACT_PLAIN = `${ACT_BTN} border-border-strong bg-surface hover:bg-surface-muted disabled:hover:bg-surface`;

interface OverdueActionBarProps {
  /** 고른 줄 수 */
  count: number;
  /** 함께 취소되는 반복 일정 앞 회차 수 */
  olderCount: number;
  disabled: boolean;
  /** 폰 바텀시트에서는 아래에 붙이고 버튼을 3칸씩 놓는다 */
  sticky: boolean;
  onClear: () => void;
  onToday: () => void;
  onTomorrow: () => void;
  onPickDate: () => void;
  onBacklog: () => void;
  onCancel: () => void;
}

/** 밀린 일 패널 아래의 선택 수와 묶음 동작 버튼 5개 */
export function OverdueActionBar({
  count,
  olderCount,
  disabled,
  sticky,
  onClear,
  onToday,
  onTomorrow,
  onPickDate,
  onBacklog,
  onCancel,
}: OverdueActionBarProps) {
  return (
    <div
      className={`flex flex-col gap-2 border-t border-border bg-surface px-3 pt-2.5 pb-3 ${
        sticky ? 'sticky bottom-0' : ''
      }`}
    >
      <div className="flex text-[12.5px] text-text-muted">
        {count === 0 ? (
          <span>고를 일정을 눌러 줘</span>
        ) : (
          <>
            <span>
              <b className="font-semibold text-text">{count}개</b> 선택
            </span>
            <span className="flex-1" />
            <button type="button" onClick={onClear} className="hover:text-text">
              선택 해제
            </button>
          </>
        )}
      </div>
      {olderCount > 0 && (
        <p className="text-[12px] text-text-subtle">
          반복 일정의 앞 회차 {olderCount}개는 함께 취소돼
        </p>
      )}
      <div className={`grid gap-1.5 ${sticky ? 'grid-cols-3' : 'grid-cols-5'}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={onToday}
          className={`${ACT_BTN} border-accent bg-accent font-semibold text-accent-fg`}
        >
          오늘
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onTomorrow}
          className={`${ACT_PLAIN} text-text`}
        >
          내일
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onPickDate}
          className={`${ACT_PLAIN} text-text`}
        >
          날짜…
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onBacklog}
          className={`${ACT_PLAIN} text-text`}
        >
          백로그
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onCancel}
          className={`${ACT_PLAIN} text-danger`}
        >
          취소
        </button>
      </div>
    </div>
  );
}

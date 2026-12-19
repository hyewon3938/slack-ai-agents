import type { ScheduleStatus } from '@/features/schedule/lib/types';
import { STATUS_LABELS } from '@/features/schedule/lib/types';

/** 진행 중 카드는 배경이 surface-muted라서, 할 일·완료 배지는 surface로 바꿔 구분한다 */
const STATUS_STYLES: Record<ScheduleStatus, string> = {
  todo: 'bg-surface-muted text-text-muted group-data-[status=in-progress]/card:bg-surface',
  'in-progress': 'bg-accent text-accent-fg',
  done: 'bg-surface-muted text-text-subtle group-data-[status=in-progress]/card:bg-surface',
  cancelled: 'bg-transparent text-text-subtle shadow-[inset_0_0_0_1px_var(--border)]',
};

export function StatusBadge({ status }: { status: string }) {
  const key = (status in STATUS_STYLES ? status : 'todo') as ScheduleStatus;
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center rounded-full px-[7px] text-[11.5px] font-medium whitespace-nowrap ${STATUS_STYLES[key]}`}
    >
      {STATUS_LABELS[key] ?? status}
    </span>
  );
}

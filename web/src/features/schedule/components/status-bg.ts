/** 카드 배경. 진행 중은 한 단계 진하게, 끝난 일정은 바탕색으로 낮춘다 */
export const STATUS_BG: Record<string, string> = {
  todo: 'bg-surface',
  'in-progress': 'bg-surface-muted',
  done: 'bg-bg',
  cancelled: 'bg-bg',
};

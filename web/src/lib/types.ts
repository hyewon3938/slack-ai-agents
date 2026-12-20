import type { CSSProperties } from 'react';

// ─── 카테고리 (공통) ─────────────────────────────────

export type CategoryType = 'task' | 'event';

export const CATEGORY_TYPES: { value: CategoryType; label: string }[] = [
  { value: 'task', label: '할일' },
  { value: 'event', label: '일정' },
];

/** API 입력 검증용 카테고리 타입 집합 */
export const VALID_CATEGORY_TYPES = new Set(['task', 'event']);

export interface CategoryRow {
  id: number;
  name: string;
  color: string;
  /** 최상위는 항상 값이 있다. 하위는 null이면 상위 type을 따른다 (lookupCategory) */
  type: CategoryType | null;
  sort_order: number;
  parent_id: number | null;
}

// ─── 색상 시스템 (공통) ──────────────────────────────

/** 프리셋 색상 (파스텔 hex) */
export const PRESET_COLORS: Record<string, string> = {
  violet: '#ddd6fe',
  amber: '#fde68a',
  rose: '#fecdd3',
  emerald: '#a7f3d0',
  sky: '#bae6fd',
  blue: '#bfdbfe',
  orange: '#fed7aa',
  pink: '#fbcfe8',
  teal: '#99f6e4',
  indigo: '#c7d2fe',
  gray: '#e5e7eb',
};

/** hex 색상을 HSL로 바꾼다. h는 0~359, s와 l은 0~100 정수 */
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** 화면에 그릴 때 쓰는 채도 상한. 고른 색이 구분되게 두되, 원색은 무채색 화면에서 튀지 않게 낮춘다 */
const CATEGORY_MAX_SATURATION = 85;
/** gray 프리셋은 거의 무채색으로 둔다 */
const GRAY_SATURATION = 4;

/**
 * 카테고리 색을 CSS 변수 두 개(--cat-h, --cat-s)로 돌려준다.
 * 배경·막대·글자 색은 globals.css의 .cat-color가 라이트·다크마다 계산하고,
 * 유틸리티 bg-cat, bg-cat-bar, text-cat-fg로 쓴다. 저장값(프리셋 이름이나 hex)은 그대로 둔다.
 */
export function getCategoryVars(colorKey: string): CSSProperties {
  const { h, s } = hexToHsl(colorToHex(colorKey));
  const sat = colorKey === 'gray' ? GRAY_SATURATION : Math.min(s, CATEGORY_MAX_SATURATION);
  return { '--cat-h': String(h), '--cat-s': `${sat}%` } as CSSProperties;
}

/** 색상 키에서 hex 값 가져오기 */
export function colorToHex(colorKey: string): string {
  return PRESET_COLORS[colorKey] ?? (colorKey.startsWith('#') ? colorKey : '#6b7280');
}


// ─── 유틸리티 (공통) ─────────────────────────────────

/** 금액 포맷: 1234567 → "1,234,567원" */
export function formatAmount(amount: number): string {
  return `${amount.toLocaleString('ko-KR')}원`;
}


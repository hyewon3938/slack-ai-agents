import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { createStatusBarStore, statusBarColor } from '../status-bar';
import {
  OVERLAY_ALPHA,
  PAGE_BG,
  THEME_COLOR,
  THEME_COLOR_DIMMED,
  dimHexColor,
  mixHexColor,
} from '../theme';

describe('dimHexColor', () => {
  it('검은 막의 불투명도만큼 채널마다 어둡게 한다', () => {
    expect(dimHexColor('#ffffff', 0.36)).toBe('#a3a3a3');
    expect(dimHexColor('#17171a', 0.6)).toBe('#09090a');
    expect(dimHexColor('#ffffff', 0)).toBe('#ffffff');
    expect(dimHexColor('#ffffff', 1)).toBe('#000000');
  });
});

describe('mixHexColor', () => {
  it('두 색을 비율대로 섞고 0과 1 밖은 끝 값으로 맞춘다', () => {
    expect(mixHexColor(PAGE_BG.light, THEME_COLOR_DIMMED.light, 0)).toBe(PAGE_BG.light);
    expect(mixHexColor(PAGE_BG.light, THEME_COLOR_DIMMED.light, 1)).toBe(THEME_COLOR_DIMMED.light);
    expect(mixHexColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHexColor('#000000', '#ffffff', -1)).toBe('#000000');
    expect(mixHexColor('#000000', '#ffffff', 2)).toBe('#ffffff');
    expect(mixHexColor('#000000', '#ffffff', Number.NaN)).toBe('#000000');
  });
});

describe('주소창 색 상수', () => {
  const css = readFileSync(path.resolve(__dirname, '../../app/globals.css'), 'utf8');
  const [lightBlock, darkBlock] = css.split("[data-color-scheme='dark']");

  it('surface와 어둠막 값이 globals.css와 같다', () => {
    expect(lightBlock).toContain(`--surface: ${THEME_COLOR.light};`);
    expect(darkBlock).toContain(`--surface: ${THEME_COLOR.dark};`);
    expect(lightBlock).toContain(`--bg: ${PAGE_BG.light};`);
    expect(darkBlock).toContain(`--bg: ${PAGE_BG.dark};`);
    expect(lightBlock).toContain(`--overlay: rgba(0, 0, 0, ${OVERLAY_ALPHA.light});`);
    expect(darkBlock).toContain(`--overlay: rgba(0, 0, 0, ${OVERLAY_ALPHA.dark});`);
  });

  it('모달이 열렸을 때 색은 surface 위에 어둠막을 덮은 색이다', () => {
    expect(THEME_COLOR_DIMMED).toEqual({ light: '#a3a3a3', dark: '#09090a' });
  });
});

describe('statusBarColor', () => {
  it('열린 모달이 있으면 어두운 색, 없으면 테마 색을 쓴다', () => {
    expect(statusBarColor('light', 0)).toBe(THEME_COLOR.light);
    expect(statusBarColor('dark', 0)).toBe(THEME_COLOR.dark);
    expect(statusBarColor('light', 1)).toBe(THEME_COLOR_DIMMED.light);
    expect(statusBarColor('dark', 2)).toBe(THEME_COLOR_DIMMED.dark);
  });
});

describe('createStatusBarStore', () => {
  function setup(): { store: ReturnType<typeof createStatusBarStore>; applied: string[] } {
    const applied: string[] = [];
    const store = createStatusBarStore((color) => applied.push(color));
    return { store, applied };
  }

  it('모달이 열리면 어두운 색을 적고 닫히면 테마 색으로 되돌린다', () => {
    const { store, applied } = setup();
    store.setScheme('dark');
    const release = store.pushDim();
    release();
    expect(applied).toEqual([THEME_COLOR.dark, THEME_COLOR_DIMMED.dark, THEME_COLOR.dark]);
  });

  it('모달이 여럿 열려 있으면 마지막 하나가 닫힐 때 되돌린다', () => {
    const { store, applied } = setup();
    store.setScheme('light');
    const first = store.pushDim();
    const second = store.pushDim();
    first();
    expect(store.getColor()).toBe(THEME_COLOR_DIMMED.light);
    second();
    expect(store.getColor()).toBe(THEME_COLOR.light);
    expect(applied).toEqual([THEME_COLOR.light, THEME_COLOR_DIMMED.light, THEME_COLOR.light]);
  });

  it('같은 해제 함수를 여러 번 불러도 한 번만 센다', () => {
    const { store } = setup();
    const first = store.pushDim();
    const second = store.pushDim();
    first();
    first();
    expect(store.getColor()).toBe(THEME_COLOR_DIMMED.light);
    second();
    expect(store.getColor()).toBe(THEME_COLOR.light);
  });

  it('모달이 열린 채로 테마를 바꾸면 어두운 색을 새 테마 것으로 바꾸고 구독자에게 알린다', () => {
    const { store, applied } = setup();
    store.setScheme('light');
    const release = store.pushDim();
    let notified = 0;
    store.subscribe(() => {
      notified += 1;
    });
    store.setScheme('dark');
    expect(applied.at(-1)).toBe(THEME_COLOR_DIMMED.dark);
    expect(store.getScheme()).toBe('dark');
    expect(notified).toBe(1);
    release();
    expect(applied.at(-1)).toBe(THEME_COLOR.dark);
  });
});

/**
 * 화면 테마 선택. 저장 위치와 적용 범위는 docs/adr/0072-in-app-theme-choice.md.
 *
 * 고른 값은 브라우저 localStorage에 두고, 지금 보일 테마(light | dark)는
 * <html data-color-scheme>에 적는다. globals.css의 다크 토큰은 이 속성이 dark이고
 * 앱 셸이나 로그인 화면이 data-theme="auto"를 단 화면에서만 쓴다.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];
export const THEME_STORAGE_KEY = 'color-scheme';
export const COLOR_SCHEME_ATTR = 'data-color-scheme';
export const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

export const THEME_LABEL: Record<ThemeChoice, string> = {
  system: '시스템 설정',
  light: '라이트',
  dark: '다크',
};

/** 주소창 색. globals.css의 라이트·다크 --surface 값과 맞춘다 */
export const THEME_COLOR: Record<ColorScheme, string> = {
  light: '#ffffff',
  dark: '#17171a',
};

/** 모달 어둠막 불투명도. globals.css의 라이트·다크 --overlay 값과 맞춘다(테스트가 확인한다) */
export const OVERLAY_ALPHA: Record<ColorScheme, number> = {
  light: 0.36,
  dark: 0.6,
};

/** #rrggbb 색 위에 불투명도 alpha인 검은 막을 덮었을 때 보이는 색 */
export function dimHexColor(hex: string, alpha: number): string {
  const channels = hex.replace('#', '').match(/.{2}/g) ?? [];
  return `#${channels
    .map((channel) =>
      Math.round(parseInt(channel, 16) * (1 - alpha))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** 모달이나 바텀시트가 열려 있을 때 주소창·상태 표시줄 색. surface 위에 어둠막을 덮은 색이다 */
export const THEME_COLOR_DIMMED: Record<ColorScheme, string> = {
  light: dimHexColor(THEME_COLOR.light, OVERLAY_ALPHA.light),
  dark: dimHexColor(THEME_COLOR.dark, OVERLAY_ALPHA.dark),
};

/**
 * 페이지 배경색. globals.css의 라이트·다크 --bg 값과 맞춘다(테스트가 확인한다).
 * iOS 26 Safari는 맨 위에 fixed 요소가 없으면 body 배경색으로 상단 막대를 칠하므로,
 * 모달이 없을 때 상단 막대에 보이는 색이 이 값이다.
 */
export const PAGE_BG: Record<ColorScheme, string> = {
  light: '#fafafa',
  dark: '#0e0e10',
};

/** 두 #rrggbb 색을 t(0~1) 비율로 섞는다. t가 0이면 from, 1이면 to */
export function mixHexColor(from: string, to: string, t: number): string {
  const ratio = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const a = from.replace('#', '').match(/.{2}/g) ?? [];
  const b = to.replace('#', '').match(/.{2}/g) ?? [];
  return `#${a
    .map((channel, i) => {
      const start = parseInt(channel, 16);
      const end = parseInt(b[i] ?? channel, 16);
      return Math.round(start + (end - start) * ratio)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
}

export function parseThemeChoice(stored: string | null): ThemeChoice {
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function resolveColorScheme(choice: ThemeChoice, systemDark: boolean): ColorScheme {
  if (choice === 'system') return systemDark ? 'dark' : 'light';
  return choice;
}

/** 폰 설정 시트의 테마 세그먼트 아래 안내 문구 */
export function themeChoiceNote(choice: ThemeChoice, scheme: ColorScheme): string {
  if (choice !== 'system') return '이 기기에서만 적용됩니다.';
  return `운영체제 설정에 맞춰 지금은 ${THEME_LABEL[scheme]}로 보입니다.`;
}

/**
 * 루트 레이아웃 <head>에 넣는 인라인 스크립트. 페이지를 그리기 전에 지금 보일 테마를
 * <html>에 적고, 저장값이 없을 때 운영체제 설정이 바뀌거나 다른 탭에서 값을 바꾸면 다시 적는다.
 * 판단은 parseThemeChoice, resolveColorScheme과 같아야 한다(테스트가 확인한다).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var d=document.documentElement,m=window.matchMedia(${JSON.stringify(DARK_MEDIA_QUERY)});function a(){var v=window.localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});d.setAttribute(${JSON.stringify(COLOR_SCHEME_ATTR)},v==='light'||v==='dark'?v:m.matches?'dark':'light')}a();m.addEventListener('change',a);window.addEventListener('storage',function(e){if(e.key===null||e.key===${JSON.stringify(THEME_STORAGE_KEY)})a()})}catch(e){}})();`;

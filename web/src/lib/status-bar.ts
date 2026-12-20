/**
 * 주소창·상태 표시줄 색 상태. 화면 테마에 맞춘 기본 색과, 지금 열려 있는 모달·바텀시트 수를 함께 들고
 * 하나라도 열려 있으면 어둠막을 덮은 색을 쓴다.
 *
 * Android Chrome은 <meta name="theme-color">를 읽고, iOS 26 Safari와 홈 화면 앱은 화면 맨 위에 붙은
 * fixed 요소의 배경색을 읽는다. 앞쪽은 이 상태가 메타 태그에 적고, 뒤쪽은 StatusBarDim이 그리는 띠가 맡는다.
 */

import { THEME_COLOR, THEME_COLOR_DIMMED, type ColorScheme } from './theme';

export function statusBarColor(scheme: ColorScheme, dimCount: number): string {
  return dimCount > 0 ? THEME_COLOR_DIMMED[scheme] : THEME_COLOR[scheme];
}

export interface StatusBarStore {
  /** 화면 테마가 정한 기본 색. 테마를 따르지 않는 화면은 light를 넘긴다 */
  setScheme: (scheme: ColorScheme) => void;
  /** 모달 하나가 열렸음을 알린다. 돌려받은 함수를 부르면 닫힌 것으로 센다(여러 번 불러도 한 번만 센다) */
  pushDim: () => () => void;
  getScheme: () => ColorScheme;
  getColor: () => string;
  /** 기본 색이 바뀔 때 부른다. useSyncExternalStore에 넘긴다 */
  subscribe: (listener: () => void) => () => void;
}

export function createStatusBarStore(apply: (color: string) => void): StatusBarStore {
  let scheme: ColorScheme = 'light';
  let dimCount = 0;
  let applied: string | null = null;
  const listeners = new Set<() => void>();

  const update = (): void => {
    const color = statusBarColor(scheme, dimCount);
    if (color === applied) return;
    applied = color;
    apply(color);
  };

  return {
    setScheme(next): void {
      if (next === scheme && applied !== null) return;
      scheme = next;
      update();
      listeners.forEach((listener) => listener());
    },
    pushDim(): () => void {
      dimCount += 1;
      update();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        dimCount -= 1;
        update();
      };
    },
    getScheme: () => scheme,
    getColor: () => statusBarColor(scheme, dimCount),
    subscribe(listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const statusBar = createStatusBarStore((color) => {
  if (typeof document === 'undefined') return;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
});

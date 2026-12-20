'use client';

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { statusBar } from '@/lib/status-bar';
import { PAGE_BG, THEME_COLOR_DIMMED, mixHexColor } from '@/lib/theme';

interface StatusBarDimProps {
  /** 어둡게 세는 동안 true. 바텀시트처럼 닫는 애니메이션 동안 남아 있는 화면은 닫기 시작할 때 false로 바꾼다 */
  active?: boolean;
  /**
   * 서서히 나타나고 사라지는 어둠막. 주면 이 요소의 지금 불투명도를 매 프레임 읽어 상단 띠 색을
   * 같은 비율로 바꾸므로, 상단 막대가 어둠막과 같은 시간 동안 함께 어두워지고 밝아진다.
   * 주지 않으면 띠는 처음부터 어둠막 색이다.
   */
  fadeRef?: RefObject<HTMLElement | null>;
}

/**
 * 모달·바텀시트 안에 넣으면 열려 있는 동안 주소창과 휴대폰 상태 표시줄을 어둠막 색으로 바꾼다.
 *
 * theme-color 메타는 status-bar 상태가 바꾸고, iOS 26 Safari와 홈 화면 앱에는 화면 맨 위에 붙는 띠를 둔다.
 * Safari는 맨 위 fixed 요소의 배경색 값을 읽으므로, 띠는 배경을 글자 모양으로만 칠해(background-clip: text)
 * 글자가 없는 띠가 화면에 보이지 않게 했다. 클릭도 막지 않는다.
 * 어둠막이 다 사라진 뒤에는 띠 색이 페이지 배경색(PAGE_BG)과 같아서, 띠가 빠져도 상단 막대 색이 튀지 않는다.
 * CSS로 숨겨진 모달(md:hidden 바텀시트 등)은 어둡게 세지 않는다.
 */
export function StatusBarDim({ active = true, fadeRef }: StatusBarDimProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const scheme = useSyncExternalStore(
    statusBar.subscribe,
    statusBar.getScheme,
    () => 'light' as const,
  );

  // Android Chrome이 읽는 theme-color 메타. 열려 있고 화면에 보이는 동안만 어둡게 센다
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !active) return;
    let release: (() => void) | null = null;

    const sync = () => {
      const shown = strip.getClientRects().length > 0;
      if (shown && !release) {
        release = statusBar.pushDim();
      } else if (!shown && release) {
        release();
        release = null;
      }
    };

    sync();
    // <dialog>는 부모 Modal의 effect가 showModal()을 부른 뒤에 보이므로 다음 프레임에 한 번 더 확인한다
    const frame = requestAnimationFrame(sync);
    window.addEventListener('resize', sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', sync);
      release?.();
    };
  }, [active]);

  // iOS가 읽는 상단 띠 색. 어둠막이 있으면 그 불투명도가 목표에 닿을 때까지 매 프레임 따라간다
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const dimmed = THEME_COLOR_DIMMED[scheme];
    const fade = fadeRef?.current;
    if (!fade) {
      strip.style.backgroundColor = dimmed;
      return;
    }

    const target = active ? 1 : 0;
    let frame = 0;
    let frames = 0;
    let last = -1;
    const tick = () => {
      const opacity = parseFloat(getComputedStyle(fade).opacity);
      const progress = Number.isFinite(opacity) ? opacity : target;
      if (progress !== last) {
        strip.style.backgroundColor = mixHexColor(PAGE_BG[scheme], dimmed, progress);
        last = progress;
      }
      frames += 1;
      // transition은 클래스가 바뀐 다음 프레임부터 움직일 수 있어서, 목표와 같아도 처음 몇 프레임은 더 본다
      if (progress !== target || frames < 3) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [active, fadeRef, scheme]);

  return (
    <div
      ref={stripRef}
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0"
      style={{
        height: 'max(11px, env(safe-area-inset-top))',
        backgroundClip: 'text',
        WebkitBackgroundClip: 'text',
        color: 'transparent',
      }}
    />
  );
}

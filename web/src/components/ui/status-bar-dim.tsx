'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { statusBar } from '@/lib/status-bar';
import { THEME_COLOR_DIMMED } from '@/lib/theme';

/**
 * 모달·바텀시트 안에 넣으면 열려 있는 동안 주소창과 휴대폰 상태 표시줄을 어둠막 색으로 바꾼다.
 *
 * theme-color 메타는 status-bar 상태가 바꾸고, iOS 26 Safari와 홈 화면 앱에는 화면 맨 위에 붙는 띠를 둔다.
 * Safari는 맨 위 fixed 요소의 배경색 값을 읽으므로, 띠는 배경을 글자 모양으로만 칠해(background-clip: text)
 * 글자가 없는 띠가 화면에 보이지 않게 했다. 클릭도 막지 않는다.
 * CSS로 숨겨진 모달(md:hidden 바텀시트 등)은 어둡게 세지 않는다.
 */
export function StatusBarDim() {
  const stripRef = useRef<HTMLDivElement>(null);
  const scheme = useSyncExternalStore(statusBar.subscribe, statusBar.getScheme, () => 'light' as const);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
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
  }, []);

  return (
    <div
      ref={stripRef}
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0"
      style={{
        height: 'max(11px, env(safe-area-inset-top))',
        backgroundColor: THEME_COLOR_DIMMED[scheme],
        backgroundClip: 'text',
        WebkitBackgroundClip: 'text',
        color: 'transparent',
      }}
    />
  );
}

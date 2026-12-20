'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ComputerDesktopIcon, MoonIcon, SunIcon } from '@/components/ui/icons';
import {
  COLOR_SCHEME_ATTR,
  DARK_MEDIA_QUERY,
  THEME_CHOICES,
  THEME_LABEL,
  THEME_STORAGE_KEY,
  parseThemeChoice,
  resolveColorScheme,
  type ColorScheme,
  type ThemeChoice,
} from '@/lib/theme';
import { statusBar } from '@/lib/status-bar';

// ─── 고른 값 (localStorage) ────────────────────────────────

const choiceListeners = new Set<() => void>();

function subscribeChoice(onChange: () => void) {
  choiceListeners.add(onChange);
  window.addEventListener('storage', onChange);
  return () => {
    choiceListeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readChoice(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/** 고른 값을 저장하고 <html>의 지금 테마를 바로 바꾼다. 시스템 설정은 저장값을 지운다 */
export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // 저장소를 못 쓰는 브라우저는 이번 페이지에만 적용한다
  }
  const systemDark = window.matchMedia(DARK_MEDIA_QUERY).matches;
  document.documentElement.setAttribute(COLOR_SCHEME_ATTR, resolveColorScheme(choice, systemDark));
  choiceListeners.forEach((listener) => listener());
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribeChoice, readChoice, () => 'system');
}

// ─── 지금 보이는 테마 (<html data-color-scheme>) ──────────────

function subscribeScheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: [COLOR_SCHEME_ATTR] });
  return () => observer.disconnect();
}

function readScheme(): ColorScheme {
  return document.documentElement.getAttribute(COLOR_SCHEME_ATTR) === 'dark' ? 'dark' : 'light';
}

/** 인라인 스크립트와 setThemeChoice가 적은 지금 테마. 운영체제 설정이 바뀌어도 따라온다 */
export function useColorScheme(): ColorScheme {
  return useSyncExternalStore(subscribeScheme, readScheme, () => 'light');
}

/**
 * 주소창 색을 지금 화면의 surface 색으로 맞춘다.
 * followsTheme가 false인 화면(다크를 켜지 않은 섹션)은 라이트 색을 쓴다.
 * 모달이 열려 있는 동안은 status-bar 상태가 어둠막을 덮은 색을 유지한다.
 */
export function useThemeColorSync(followsTheme: boolean) {
  const scheme = useColorScheme();
  const base = followsTheme ? scheme : 'light';
  useEffect(() => {
    statusBar.setScheme(base);
  }, [base]);
}

// ─── 화면 조각 ──────────────────────────────────────────

const CHOICE_ICON = {
  system: ComputerDesktopIcon,
  light: SunIcon,
  dark: MoonIcon,
} satisfies Record<ThemeChoice, React.ComponentType<{ size?: number }>>;

/** 폰 세그먼트처럼 좁은 칸에 쓰는 짧은 이름 */
const SHORT_LABEL: Record<ThemeChoice, string> = {
  system: '시스템',
  light: '라이트',
  dark: '다크',
};

export function ThemeChoiceIcon({ choice, size = 18 }: { choice: ThemeChoice; size?: number }) {
  const Icon = CHOICE_ICON[choice];
  return <Icon size={size} />;
}

const SEGMENT_ITEM = (active: boolean) =>
  active
    ? 'bg-segment-active font-semibold text-text shadow-segment'
    : 'text-text-subtle hover:text-text';

/**
 * 시스템 설정·라이트·다크 세그먼트.
 * icon은 사이드바와 로그인 화면용 아이콘 3개, wide는 폰 설정 시트용 아이콘과 이름을 같이 쓴 전체 너비 칸이다.
 */
export function ThemeSegment({ variant }: { variant: 'icon' | 'wide' }) {
  const choice = useThemeChoice();
  const wide = variant === 'wide';
  return (
    <div
      role="radiogroup"
      aria-label="화면 테마"
      className={`${wide ? 'flex' : 'inline-flex'} gap-0.5 rounded-[9px] bg-surface-muted p-[3px]`}
    >
      {THEME_CHOICES.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={choice === option}
          aria-label={wide ? undefined : THEME_LABEL[option]}
          title={wide ? undefined : THEME_LABEL[option]}
          onClick={() => setThemeChoice(option)}
          className={`flex items-center justify-center gap-1.5 rounded-[7px] transition ${
            wide ? 'h-[38px] flex-1 text-[13.5px]' : 'h-[26px] w-[30px]'
          } ${SEGMENT_ITEM(choice === option)}`}
        >
          <ThemeChoiceIcon choice={option} size={16} />
          {wide && SHORT_LABEL[option]}
        </button>
      ))}
    </div>
  );
}

const MENU_WIDTH = 150;

/** 접은 사이드바용. 지금 고른 값의 아이콘 하나를 두고 누르면 오른쪽에 3가지 메뉴를 연다 */
export function ThemeMenuButton() {
  const choice = useThemeChoice();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, bottom: 0 });

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setMenuPos({ left: rect.right + 10, bottom: window.innerHeight - rect.bottom });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, updatePosition]);

  const label = `화면 테마: ${THEME_LABEL[choice]}`;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-9 w-full items-center justify-center rounded-control text-text-muted transition hover:bg-surface-muted hover:text-text"
      >
        <ThemeChoiceIcon choice={choice} />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="화면 테마"
            className="fixed z-[9999] rounded-[10px] border border-border bg-surface p-1 shadow-elevated"
            style={{ left: menuPos.left, bottom: menuPos.bottom, width: MENU_WIDTH }}
          >
            {THEME_CHOICES.map((option) => {
              const active = choice === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setThemeChoice(option);
                    setOpen(false);
                  }}
                  className={`flex h-[34px] w-full items-center gap-2.5 rounded-[7px] px-2.5 text-[13.5px] transition hover:bg-surface-muted hover:text-text ${
                    active ? 'font-semibold text-text' : 'text-text-muted'
                  }`}
                >
                  <ThemeChoiceIcon choice={option} size={16} />
                  {THEME_LABEL[option]}
                  {active && (
                    <span className="ml-auto">
                      <CheckIcon size={15} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

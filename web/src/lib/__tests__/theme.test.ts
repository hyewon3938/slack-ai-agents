import { describe, expect, it } from 'vitest';
import {
  COLOR_SCHEME_ATTR,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  parseThemeChoice,
  resolveColorScheme,
  themeChoiceNote,
} from '../theme';

describe('parseThemeChoice', () => {
  it('light와 dark만 그대로 쓰고 나머지는 시스템 설정으로 본다', () => {
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice('dark')).toBe('dark');
    expect(parseThemeChoice(null)).toBe('system');
    expect(parseThemeChoice('system')).toBe('system');
    expect(parseThemeChoice('DARK')).toBe('system');
  });
});

describe('resolveColorScheme', () => {
  it('시스템 설정이면 운영체제 값을 따른다', () => {
    expect(resolveColorScheme('system', true)).toBe('dark');
    expect(resolveColorScheme('system', false)).toBe('light');
  });

  it('직접 고르면 운영체제 값과 상관없이 고른 값을 쓴다', () => {
    expect(resolveColorScheme('dark', false)).toBe('dark');
    expect(resolveColorScheme('light', true)).toBe('light');
  });
});

describe('themeChoiceNote', () => {
  it('시스템 설정이면 지금 보이는 테마를 알려 준다', () => {
    expect(themeChoiceNote('system', 'dark')).toBe('운영체제 설정에 맞춰 지금은 다크로 보입니다.');
    expect(themeChoiceNote('system', 'light')).toBe('운영체제 설정에 맞춰 지금은 라이트로 보입니다.');
  });

  it('직접 고르면 이 기기에만 적용된다고 알려 준다', () => {
    expect(themeChoiceNote('dark', 'dark')).toBe('이 기기에서만 적용됩니다.');
  });
});

interface InitScriptRun {
  scheme: () => string | undefined;
  changeSystem: (dark: boolean) => void;
  changeStorage: (key: string | null, value: string | null) => void;
}

/** 브라우저 객체를 흉내 내어 인라인 스크립트를 실행한다 */
function runInitScript(stored: string | null, systemDark: boolean): InitScriptRun {
  const attrs = new Map<string, string>();
  const storage = new Map<string, string>();
  if (stored !== null) storage.set(THEME_STORAGE_KEY, stored);
  let mediaListener: (() => void) | undefined;
  let storageListener: ((e: { key: string | null }) => void) | undefined;
  const media = {
    matches: systemDark,
    addEventListener: (_type: string, listener: () => void): void => {
      mediaListener = listener;
    },
  };
  const window = {
    matchMedia: (): typeof media => media,
    localStorage: { getItem: (key: string): string | null => storage.get(key) ?? null },
    addEventListener: (_type: string, listener: (e: { key: string | null }) => void): void => {
      storageListener = listener;
    },
  };
  const document = {
    documentElement: {
      setAttribute: (name: string, value: string): void => {
        attrs.set(name, value);
      },
    },
  };
  new Function('window', 'document', THEME_INIT_SCRIPT)(window, document);

  return {
    scheme: (): string | undefined => attrs.get(COLOR_SCHEME_ATTR),
    changeSystem: (dark: boolean): void => {
      media.matches = dark;
      mediaListener?.();
    },
    changeStorage: (key: string | null, value: string | null): void => {
      if (value === null) storage.delete(THEME_STORAGE_KEY);
      else storage.set(THEME_STORAGE_KEY, value);
      storageListener?.({ key });
    },
  };
}

describe('THEME_INIT_SCRIPT', () => {
  const cases: [string | null, boolean][] = [
    [null, false],
    [null, true],
    ['light', true],
    ['dark', false],
    ['broken', true],
  ];

  it.each(cases)(
    '저장값 %s, 운영체제 다크 %s일 때 resolveColorScheme과 같은 값을 적는다',
    (stored, dark) => {
      const page = runInitScript(stored, dark);
      expect(page.scheme()).toBe(resolveColorScheme(parseThemeChoice(stored), dark));
    },
  );

  it('저장값이 없으면 운영체제 설정이 바뀔 때 다시 적는다', () => {
    const page = runInitScript(null, false);
    page.changeSystem(true);
    expect(page.scheme()).toBe('dark');
  });

  it('직접 고른 값이 있으면 운영체제 설정이 바뀌어도 그대로 둔다', () => {
    const page = runInitScript('light', false);
    page.changeSystem(true);
    expect(page.scheme()).toBe('light');
  });

  it('다른 탭에서 테마를 바꾸면 다시 적는다', () => {
    const page = runInitScript(null, false);
    page.changeStorage(THEME_STORAGE_KEY, 'dark');
    expect(page.scheme()).toBe('dark');
    page.changeStorage('sidebar-collapsed', null);
    expect(page.scheme()).toBe('dark');
    page.changeStorage(null, null);
    expect(page.scheme()).toBe('light');
  });
});

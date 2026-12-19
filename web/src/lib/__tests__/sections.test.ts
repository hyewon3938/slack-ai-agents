import { describe, expect, it } from 'vitest';
import {
  SECTIONS,
  findSection,
  followsSystemTheme,
  getEnabledSections,
  isUnderPath,
  type Section,
} from '../sections';

const section = (overrides: Partial<Section>): Section => ({
  id: 'schedules',
  label: '일정',
  icon: 'calendar',
  basePath: '/schedules',
  enabled: true,
  darkMode: false,
  pages: [],
  ...overrides,
});

describe('isUnderPath', () => {
  it('같은 경로와 하위 경로를 포함한다', () => {
    expect(isUnderPath('/life', '/life')).toBe(true);
    expect(isUnderPath('/life/sleep', '/life')).toBe(true);
  });

  it('이름이 같은 글자로 시작하는 다른 경로는 제외한다', () => {
    expect(isUnderPath('/lifestyle', '/life')).toBe(false);
  });
});

describe('SECTIONS', () => {
  it('지금은 일정 섹션만 메뉴에 보인다', () => {
    expect(getEnabledSections().map((s) => s.id)).toEqual(['schedules']);
  });

  it('섹션의 하위 페이지는 모두 그 섹션 경로 아래에 있다', () => {
    for (const s of SECTIONS) {
      for (const page of s.pages) {
        expect(isUnderPath(page.href, s.basePath)).toBe(true);
      }
    }
  });
});

describe('findSection', () => {
  it('숨긴 섹션도 경로로 찾는다', () => {
    expect(findSection('/budget/manage')?.id).toBe('budget');
  });

  it('섹션 밖 경로는 undefined', () => {
    expect(findSection('/login')).toBeUndefined();
  });
});

describe('followsSystemTheme', () => {
  const sections = [
    section({ id: 'schedules', basePath: '/schedules', darkMode: true }),
    section({ id: 'life', basePath: '/life', darkMode: false }),
  ];

  it('다크를 켠 섹션에서만 true', () => {
    expect(followsSystemTheme('/schedules/calendar', sections)).toBe(true);
    expect(followsSystemTheme('/life/routine', sections)).toBe(false);
  });

  it('섹션 밖 경로는 라이트로 둔다', () => {
    expect(followsSystemTheme('/login', sections)).toBe(false);
  });

  it('섹션이 꺼져 있어도 다크를 켠 페이지와 그 아래 경로는 true', () => {
    const partial = [
      section({
        id: 'schedules',
        basePath: '/schedules',
        darkMode: false,
        pages: [
          { href: '/schedules/calendar', label: '캘린더', icon: 'calendar', darkMode: true },
          { href: '/schedules/backlog', label: '백로그', icon: 'backlog' },
        ],
      }),
    ];
    expect(followsSystemTheme('/schedules/calendar', partial)).toBe(true);
    expect(followsSystemTheme('/schedules/calendar/x', partial)).toBe(true);
    expect(followsSystemTheme('/schedules/backlog', partial)).toBe(false);
  });

  it('실제 설정에서는 캘린더만 다크를 따르고 백로그·카테고리는 라이트', () => {
    expect(followsSystemTheme('/schedules/calendar')).toBe(true);
    expect(followsSystemTheme('/schedules/backlog')).toBe(false);
    expect(followsSystemTheme('/schedules/categories')).toBe(false);
  });

  it('숨긴 생활·지출 섹션은 다크를 켜지 않는다', () => {
    expect(followsSystemTheme('/life/routine')).toBe(false);
    expect(followsSystemTheme('/budget/manage')).toBe(false);
  });
});

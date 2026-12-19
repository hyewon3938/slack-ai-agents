/**
 * 대시보드 섹션 설정. 메뉴(데스크톱 사이드바, 폰 하단 탭)는 이 목록에서 만든다.
 *
 * - enabled: false인 섹션은 메뉴에서만 빠진다. 주소로 열면 화면은 그대로 열리고 로그인 검사도 같다.
 * - darkMode: true인 섹션이나 페이지에서만 앱 셸이 운영체제 다크 설정을 따른다.
 *   화면 내용을 디자인 토큰으로 옮긴 곳만 켠다(docs/design-system.md 「다크 모드 적용 범위」).
 *   섹션의 일부 화면만 옮겼으면 섹션은 끄고 그 페이지에 켠다.
 */

export type SectionId = 'schedules' | 'life' | 'budget';
export type NavIconName = 'calendar' | 'backlog' | 'tag' | 'sun' | 'wallet';

export interface SectionPage {
  href: string;
  label: string;
  icon: NavIconName;
  /** 섹션 darkMode가 꺼져 있어도 이 페이지와 그 아래 경로에서는 다크를 따른다 */
  darkMode?: boolean;
}

export interface Section {
  id: SectionId;
  label: string;
  icon: NavIconName;
  basePath: string;
  enabled: boolean;
  darkMode: boolean;
  pages: SectionPage[];
}

export const SECTIONS: readonly Section[] = [
  {
    id: 'schedules',
    label: '일정',
    icon: 'calendar',
    basePath: '/schedules',
    enabled: true,
    // 백로그와 카테고리 화면은 아직 토큰으로 옮기지 않아 캘린더 페이지만 켠다
    darkMode: false,
    pages: [
      { href: '/schedules/calendar', label: '캘린더', icon: 'calendar', darkMode: true },
      { href: '/schedules/backlog', label: '백로그', icon: 'backlog' },
      { href: '/schedules/categories', label: '카테고리', icon: 'tag' },
    ],
  },
  {
    id: 'life',
    label: '생활',
    icon: 'sun',
    basePath: '/life',
    enabled: false,
    darkMode: false,
    pages: [
      { href: '/life/routine', label: '루틴', icon: 'sun' },
      { href: '/life/sleep', label: '수면', icon: 'sun' },
    ],
  },
  {
    id: 'budget',
    label: '지출',
    icon: 'wallet',
    basePath: '/budget',
    enabled: false,
    darkMode: false,
    pages: [
      { href: '/budget/manage', label: '관리', icon: 'wallet' },
      { href: '/budget/analysis', label: '분석', icon: 'wallet' },
      { href: '/budget/settings', label: '설정', icon: 'wallet' },
    ],
  },
];

/** 경로가 base와 같거나 base 아래인지. `/life`가 `/lifestyle`에 걸리지 않게 경계를 본다 */
export function isUnderPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function getEnabledSections(sections: readonly Section[] = SECTIONS): Section[] {
  return sections.filter((s) => s.enabled);
}

/** 지금 경로가 속한 섹션. 켜지지 않은 섹션도 찾는다 */
export function findSection(pathname: string, sections: readonly Section[] = SECTIONS): Section | undefined {
  return sections.find((s) => isUnderPath(pathname, s.basePath));
}

/** 앱 셸이 운영체제 다크 설정을 따를지 */
export function followsSystemTheme(pathname: string, sections: readonly Section[] = SECTIONS): boolean {
  const section = findSection(pathname, sections);
  if (!section) return false;
  if (section.darkMode) return true;
  return section.pages.some((p) => p.darkMode === true && isUnderPath(pathname, p.href));
}

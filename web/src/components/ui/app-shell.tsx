'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import {
  ThemeChoiceIcon,
  ThemeMenuButton,
  ThemeSegment,
  useColorScheme,
  useThemeChoice,
  useThemeColorSync,
} from '@/components/ui/theme-choice';
import {
  ArrowRightStartOnRectangleIcon,
  CalendarIcon,
  Cog6ToothIcon,
  QueueListIcon,
  SidebarIcon,
  SunIcon,
  TagIcon,
  WalletIcon,
} from '@/components/ui/icons';
import {
  findSection,
  followsSystemTheme,
  getEnabledSections,
  isUnderPath,
  type NavIconName,
  type Section,
} from '@/lib/sections';
import { themeChoiceNote } from '@/lib/theme';

type IconComponent = React.ComponentType<{ className?: string; size?: number }>;

const NAV_ICONS: Record<NavIconName, IconComponent> = {
  calendar: CalendarIcon,
  backlog: QueueListIcon,
  tag: TagIcon,
  sun: SunIcon,
  wallet: WalletIcon,
};

// ─── 사이드바 접힘 상태 (localStorage) ─────────────────────

const COLLAPSED_KEY = 'sidebar-collapsed';
/** 저장된 값이 없을 때의 기본값. 주간 뷰 7열 폭을 확보하려고 펼침을 기본으로 둔다 */
const COLLAPSED_DEFAULT = false;
const collapsedListeners = new Set<() => void>();

function subscribeCollapsed(onChange: () => void) {
  collapsedListeners.add(onChange);
  window.addEventListener('storage', onChange);
  return () => {
    collapsedListeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readCollapsed(): boolean {
  const stored = window.localStorage.getItem(COLLAPSED_KEY);
  return stored === null ? COLLAPSED_DEFAULT : stored === '1';
}

function writeCollapsed(collapsed: boolean) {
  window.localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  collapsedListeners.forEach((listener) => listener());
}

function useSidebarCollapsed(): [boolean, (collapsed: boolean) => void] {
  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    readCollapsed,
    () => COLLAPSED_DEFAULT,
  );
  return [collapsed, writeCollapsed];
}

// ─── 앱 셸 ─────────────────────────────────────────────

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const sections = getEnabledSections();
  const current = findSection(pathname);
  const followsSystem = followsSystemTheme(pathname);
  useThemeColorSync(followsSystem);

  const handleLogout = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    router.push('/login');
  };

  return (
    <div data-theme={followsSystem ? 'auto' : 'light'} className="flex min-h-dvh bg-bg text-text">
      <Sidebar
        sections={sections}
        current={current}
        pathname={pathname}
        followsTheme={followsSystem}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {sections.length > 1 && current?.enabled && (
          <MobileSubTabs section={current} pathname={pathname} />
        )}
        <main className="flex flex-1 flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
          {children}
        </main>
      </div>

      <MobileTabBar
        sections={sections}
        current={current}
        pathname={pathname}
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <BottomSheet open={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <h4 className="px-5 pt-1 pb-2.5 text-[15px] font-semibold">설정</h4>
        <SheetThemeSetting followsTheme={followsSystem} />
        <button
          onClick={() => {
            setSettingsOpen(false);
            handleLogout();
          }}
          className="flex w-full items-center gap-3 px-5 py-[13px] text-[14.5px] text-text"
        >
          <ArrowRightStartOnRectangleIcon size={20} />
          로그아웃
        </button>
      </BottomSheet>
    </div>
  );
}

// ─── 폰 설정 시트의 화면 테마 ─────────────────────────────

function SheetThemeSetting({ followsTheme }: { followsTheme: boolean }) {
  const choice = useThemeChoice();
  const scheme = useColorScheme();

  if (!followsTheme) {
    return (
      <div className="flex items-center gap-3 px-5 py-[13px] text-[14.5px] text-text-muted">
        <SunIcon size={20} />
        화면 테마
        <span className="ml-auto text-[12.5px] text-text-subtle">이 화면은 라이트 고정</span>
      </div>
    );
  }

  return (
    <div className="px-5 pt-2 pb-3.5">
      <div className="mb-2.5 flex items-center gap-3 text-[14.5px] text-text-muted">
        <ThemeChoiceIcon choice={choice} size={20} />
        화면 테마
      </div>
      <ThemeSegment variant="wide" />
      <p className="mt-2 text-xs text-text-subtle">{themeChoiceNote(choice, scheme)}</p>
    </div>
  );
}

// ─── 데스크톱 사이드바 ──────────────────────────────────

interface NavProps {
  sections: Section[];
  current: Section | undefined;
  pathname: string;
}

function Sidebar({
  sections,
  current,
  pathname,
  followsTheme,
  onLogout,
}: NavProps & { followsTheme: boolean; onLogout: () => void }) {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const single = sections.length === 1;

  return (
    <aside
      className={`sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-surface transition-[width] duration-200 ease-out md:flex ${
        collapsed ? 'w-16' : 'w-[232px]'
      }`}
    >
      <div
        className={`flex h-14 shrink-0 items-center ${collapsed ? 'justify-center px-0' : 'justify-between pr-3 pl-[18px]'}`}
      >
        {!collapsed && (
          <span className="text-[15px] font-bold tracking-[-0.01em] whitespace-nowrap">
            Life Dashboard
          </span>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? '사이드바 펴기' : '사이드바 접기'}
          aria-label={collapsed ? '사이드바 펴기' : '사이드바 접기'}
          className="flex h-8 w-8 items-center justify-center rounded-control text-text-subtle transition hover:bg-surface-muted hover:text-text"
        >
          <SidebarIcon size={18} />
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-1.5">
        {single ? (
          <>
            {!collapsed && (
              <div className="px-2.5 pt-2.5 pb-1.5 text-[11.5px] font-semibold tracking-[0.02em] text-text-subtle">
                {sections[0].label}
              </div>
            )}
            {sections[0].pages.map((page) => (
              <SidebarLink
                key={page.href}
                href={page.href}
                label={page.label}
                icon={NAV_ICONS[page.icon]}
                active={isUnderPath(pathname, page.href)}
                collapsed={collapsed}
              />
            ))}
          </>
        ) : (
          sections.map((section) => {
            const isCurrent = current?.id === section.id;
            return (
              <div key={section.id} className="flex flex-col gap-0.5">
                <SidebarLink
                  href={section.pages[0]?.href ?? section.basePath}
                  label={section.label}
                  icon={NAV_ICONS[section.icon]}
                  active={collapsed && isCurrent}
                  collapsed={collapsed}
                  variant={isCurrent ? 'section' : 'section-muted'}
                />
                {isCurrent &&
                  !collapsed &&
                  section.pages.map((page) => (
                    <SidebarLink
                      key={page.href}
                      href={page.href}
                      label={page.label}
                      active={isUnderPath(pathname, page.href)}
                      collapsed={false}
                      variant="sub"
                    />
                  ))}
              </div>
            );
          })
        )}
      </nav>

      <div className="border-t border-border p-2.5">
        {/* 다크를 켜지 않은 섹션은 저장값과 상관없이 라이트라서 테마 선택을 숨긴다 */}
        {followsTheme &&
          (collapsed ? (
            <ThemeMenuButton />
          ) : (
            <div className="flex h-10 items-center justify-between pr-1 pl-2.5 text-sm text-text-muted">
              화면 테마
              <ThemeSegment variant="icon" />
            </div>
          ))}
        <button
          onClick={onLogout}
          title="로그아웃"
          className={`flex h-9 w-full items-center gap-2.5 rounded-control text-sm text-text-muted transition hover:bg-surface-muted hover:text-text ${
            collapsed ? 'justify-center' : 'px-2.5'
          }`}
        >
          <ArrowRightStartOnRectangleIcon size={18} />
          {!collapsed && '로그아웃'}
        </button>
      </div>
    </aside>
  );
}

interface SidebarLinkProps {
  href: string;
  label: string;
  icon?: IconComponent;
  active: boolean;
  collapsed: boolean;
  variant?: 'page' | 'section' | 'section-muted' | 'sub';
}

function SidebarLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed,
  variant = 'page',
}: SidebarLinkProps) {
  const size = {
    page: 'h-9 text-sm',
    section: 'h-9 text-[13px] font-semibold',
    'section-muted': 'h-9 text-[13px] font-medium',
    sub: 'h-[34px] pl-[38px] text-[13.5px]',
  }[variant];

  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      className={`flex shrink-0 items-center gap-2.5 rounded-control whitespace-nowrap transition ${size} ${
        collapsed ? 'justify-center' : 'px-2.5'
      } ${active ? 'bg-selected font-semibold text-text' : 'text-text-muted hover:bg-surface-muted hover:text-text'}`}
    >
      {Icon && <Icon size={18} />}
      {!collapsed && label}
    </Link>
  );
}

// ─── 폰 하단 탭과 하위 탭 ────────────────────────────────

function MobileTabBar({
  sections,
  current,
  pathname,
  settingsOpen,
  onOpenSettings,
}: NavProps & { settingsOpen: boolean; onOpenSettings: () => void }) {
  // 켜진 섹션이 하나면 그 섹션의 하위 페이지를 탭에 펼친다
  const tabs =
    sections.length === 1
      ? sections[0].pages.map((page) => ({
          href: page.href,
          label: page.label,
          Icon: NAV_ICONS[page.icon],
          active: isUnderPath(pathname, page.href),
        }))
      : sections.map((section) => ({
          href: section.pages[0]?.href ?? section.basePath,
          label: section.label,
          Icon: NAV_ICONS[section.icon],
          active: current?.id === section.id,
        }));

  const tabClass = (active: boolean) =>
    `flex flex-1 flex-col items-center gap-[3px] pt-[9px] pb-1 text-[11px] ${
      active ? 'font-semibold text-text' : 'text-text-subtle'
    }`;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="flex">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            className={tabClass(tab.active)}
          >
            <tab.Icon size={22} />
            <span>{tab.label}</span>
          </Link>
        ))}
        <button onClick={onOpenSettings} className={tabClass(settingsOpen)}>
          <Cog6ToothIcon size={22} />
          <span>설정</span>
        </button>
      </div>
    </nav>
  );
}

/** 섹션이 여럿일 때 폰 상단에 보여 주는 지금 섹션의 하위 페이지 탭 */
function MobileSubTabs({ section, pathname }: { section: Section; pathname: string }) {
  return (
    <div className="flex gap-5 border-b border-border bg-surface px-4 md:hidden">
      {section.pages.map((page) => {
        const active = isUnderPath(pathname, page.href);
        return (
          <Link
            key={page.href}
            href={page.href}
            aria-current={active ? 'page' : undefined}
            className={`-mb-px border-b-2 py-2.5 text-[13.5px] ${
              active ? 'border-text font-semibold text-text' : 'border-transparent text-text-subtle'
            }`}
          >
            {page.label}
          </Link>
        );
      })}
    </div>
  );
}

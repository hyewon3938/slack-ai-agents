'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface LinkTab {
  href: string;
  label: string;
}

/** 세그먼트 버튼 하나의 색. 고른 버튼만 바탕과 그림자를 준다(다크는 그림자 대신 밝은 바탕) */
const SEGMENT_ITEM = (active: boolean) =>
  active ? 'bg-segment-active text-text shadow-segment' : 'text-text-muted hover:text-text';

/** URL 기반 상단 밑줄 스타일 탭 */
export function LinkTopTabs({ tabs, maxWidth = 'max-w-5xl' }: { tabs: LinkTab[]; maxWidth?: string }) {
  const pathname = usePathname();
  return (
    <div className="border-b border-border bg-surface px-4 pt-1">
      <div className={`mx-auto flex ${maxWidth} gap-5`}>
        {tabs.map((tab) => {
          const isActive = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={`-mb-px border-b-2 py-2 text-[13.5px] transition ${
                isActive
                  ? 'border-text font-semibold text-text'
                  : 'border-transparent text-text-subtle hover:text-text-muted'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** URL 기반 세그먼트 형태 서브 탭 */
export function LinkPillTabs({ tabs, className = '' }: { tabs: LinkTab[]; className?: string }) {
  const pathname = usePathname();
  return (
    <div className={`flex rounded-control bg-surface-muted p-[3px] ${className}`}>
      {tabs.map((tab) => {
        const isActive = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? 'page' : undefined}
            className={`flex-1 rounded-[6px] py-1.5 text-center text-xs font-medium transition ${SEGMENT_ITEM(isActive)}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}

interface Tab<T extends string> {
  id: T;
  label: string;
}

interface PillTabsProps<T extends string> {
  tabs: Tab<T>[];
  active: T;
  onChange: (id: T) => void;
  className?: string;
}

/** 세그먼트 형태 서브 탭 */
export function PillTabs<T extends string>({ tabs, active, onChange, className = '' }: PillTabsProps<T>) {
  return (
    <div className={`flex rounded-control bg-surface-muted p-[3px] ${className}`}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          aria-pressed={active === tab.id}
          className={`flex-1 rounded-[6px] py-1.5 text-xs font-medium transition ${SEGMENT_ITEM(active === tab.id)}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

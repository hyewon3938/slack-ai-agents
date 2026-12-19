'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ScheduleStatus } from '@/features/schedule/lib/types';
import { SCHEDULE_STATUSES, STATUS_LABELS } from '@/features/schedule/lib/types';
import type { CategoryRow } from '@/lib/types';
import { getCategoryVars } from '@/lib/types';

export interface FilterPopoverProps {
  categories: CategoryRow[];
  /** 선택된 최상위 카테고리 id 집합 */
  selectedCategories: Set<number>;
  /** 선택된 하위 카테고리 id 집합 */
  selectedSubcategories: Set<number>;
  selectedStatuses: Set<string>;
  onToggleCategory: (topId: number) => void;
  onToggleSubcategory: (childId: number) => void;
  onToggleStatus: (status: string) => void;
  onClearFilters: () => void;
  /** 지금 보는 기간의 전체 일정 수와 필터 뒤 표시 수 */
  totalCount: number;
  shownCount: number;
  /** 폰 헤더에서는 아이콘만 보여 준다 */
  iconOnly?: boolean;
}

const CHIP =
  'inline-flex h-[26px] items-center gap-[5px] rounded-full border px-2.5 text-[12px] transition';
const CHIP_OFF = 'border-border bg-surface text-text-muted hover:bg-surface-muted';
const CHIP_ON = 'border-text bg-surface-muted font-semibold text-text';

function FilterIcon() {
  return (
    <svg
      className="h-[18px] w-[18px]"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

function Swatch({ colorKey }: { colorKey: string }) {
  return (
    <span
      className="cat-color h-2 w-2 shrink-0 rounded-full bg-cat-bar"
      style={getCategoryVars(colorKey)}
    />
  );
}

/** 캘린더 헤더의 필터 버튼과 팝오버 — 상태·카테고리·하위 카테고리 순 */
export function FilterPopover({
  categories,
  selectedCategories,
  selectedSubcategories,
  selectedStatuses,
  onToggleCategory,
  onToggleSubcategory,
  onToggleStatus,
  onClearFilters,
  totalCount,
  shownCount,
  iconOnly = false,
}: FilterPopoverProps) {
  const [open, setOpen] = useState(false);
  // 폰에서는 버튼 오른쪽에 맞추면 화면 왼쪽 밖으로 나가서, 버튼 아래 높이만 재고 화면 양옆에 맞춘다
  const [sheetTop, setSheetTop] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filterCount = selectedStatuses.size + selectedCategories.size + selectedSubcategories.size;
  const active = filterCount > 0 || open;

  useEffect(() => {
    if (!open) return;
    const handleDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleDown);
    document.addEventListener('touchstart', handleDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleDown);
      document.removeEventListener('touchstart', handleDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const topCategories = categories.filter((c) => c.parent_id === null);
  // 선택된 상위 카테고리의 하위 카테고리만 노출
  const subcategories = categories.filter(
    (c) => c.parent_id !== null && selectedCategories.has(c.parent_id),
  );

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          if (iconOnly) setSheetTop(e.currentTarget.getBoundingClientRect().bottom + 6);
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-label={iconOnly ? '필터' : undefined}
        className={`relative inline-flex h-8 items-center gap-1.5 rounded-control text-[13px] font-medium transition ${
          iconOnly ? 'w-8 justify-center' : 'px-3'
        } ${active ? 'bg-surface-muted text-text' : 'text-text-muted hover:bg-surface-muted hover:text-text'}`}
      >
        <FilterIcon />
        {!iconOnly && '필터'}
        {filterCount > 0 && (
          <span
            className={`inline-flex h-4 min-w-4 items-center justify-center rounded-lg bg-accent px-1 text-[10.5px] font-semibold text-accent-fg ${
              iconOnly ? 'absolute -top-1 -right-1' : ''
            }`}
          >
            {filterCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={iconOnly ? { top: sheetTop } : undefined}
          className={`z-20 rounded-popover border border-border bg-surface p-3.5 shadow-elevated ${
            iconOnly ? 'fixed inset-x-3' : 'absolute top-[calc(100%+6px)] right-0 w-80'
          }`}
        >
          <FilterGroup title="상태">
            {SCHEDULE_STATUSES.map((s) => {
              const on = selectedStatuses.has(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => onToggleStatus(s)}
                  className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                >
                  {STATUS_LABELS[s as ScheduleStatus]}
                </button>
              );
            })}
          </FilterGroup>

          <FilterGroup title="카테고리">
            {topCategories.map((cat) => {
              const on = selectedCategories.has(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onToggleCategory(cat.id)}
                  className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                >
                  <Swatch colorKey={cat.color} />
                  {cat.name}
                </button>
              );
            })}
          </FilterGroup>

          {subcategories.length > 0 && (
            <FilterGroup title="하위 카테고리">
              {subcategories.map((sub) => {
                const on = selectedSubcategories.has(sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onToggleSubcategory(sub.id)}
                    className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                  >
                    <Swatch colorKey={sub.color} />
                    {sub.name}
                  </button>
                );
              })}
            </FilterGroup>
          )}

          <div className="-mx-3.5 -mb-3.5 flex items-center justify-between border-t border-border px-3.5 py-2.5 text-[12px] text-text-subtle">
            <span>
              {filterCount > 0 ? `일정 ${totalCount}개 중 ${shownCount}개 표시` : '전체 표시 중'}
            </span>
            <button
              type="button"
              onClick={onClearFilters}
              className="text-text-muted transition hover:text-text"
            >
              초기화
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-3.5">
      <h6 className="mb-2 text-[11.5px] font-semibold text-text-subtle">{title}</h6>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

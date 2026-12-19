'use client';

import type { CategoryType } from '@/lib/types';
import { getCategoryVars, CATEGORY_TYPES } from '@/lib/types';

export function CategoryBadge({ name, colorKey }: { name: string; colorKey: string }) {
  return (
    <span
      className="cat-color rounded-full bg-cat px-3 py-1 text-xs font-semibold text-cat-fg"
      style={getCategoryVars(colorKey)}
    >
      {name}
    </span>
  );
}

export function TypeBadge({ type: rawType }: { type: CategoryType | null }) {
  const type = rawType ?? 'task';
  const label = CATEGORY_TYPES.find((t) => t.value === type)?.label ?? type;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs ${
        type === 'event'
          ? 'border border-border-strong text-text-muted'
          : 'border border-transparent bg-surface-muted text-text-muted'
      }`}
    >
      {label}
    </span>
  );
}

export function TypeSelector({
  value,
  onChange,
}: {
  value: CategoryType;
  onChange: (v: CategoryType) => void;
}) {
  return (
    <div className="inline-flex gap-1 rounded-control bg-surface-muted p-0.5">
      {CATEGORY_TYPES.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={`rounded-[6px] px-2.5 py-1 text-xs transition ${
            value === t.value
              ? 'bg-segment-active font-medium text-text shadow-segment'
              : 'text-text-muted hover:text-text'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

'use client';

import { getCategoryVars } from '@/lib/types';

export function CategoryBadge({ colorKey, label }: { colorKey: string; label: string }) {
  return (
    <span
      className="cat-color inline-flex h-5 items-center rounded-full bg-cat px-[7px] text-[11.5px] font-medium whitespace-nowrap text-cat-fg"
      style={getCategoryVars(colorKey)}
    >
      {label}
    </span>
  );
}

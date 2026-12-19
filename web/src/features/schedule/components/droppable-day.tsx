'use client';

import { useDroppable } from '@dnd-kit/core';

interface DroppableDayProps {
  dateStr: string;
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export function DroppableDay({ dateStr, children, className, onClick }: DroppableDayProps) {
  const { setNodeRef, isOver } = useDroppable({ id: dateStr });

  return (
    <div
      ref={setNodeRef}
      onClick={onClick}
      className={`${className ?? ''} ${isOver ? 'bg-selected outline-[1.5px] outline-offset-[-4px] outline-dashed outline-text-subtle' : ''}`}
    >
      {children}
    </div>
  );
}

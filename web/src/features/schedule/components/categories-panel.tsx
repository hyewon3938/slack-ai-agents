'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import type { CategoryRow, CategoryType } from '@/lib/types';
import { ColorPicker } from '@/components/ui/color-picker';
import { SortableCategoryItem } from './sortable-category-item';
import { SubcategoryPanel } from './subcategory-panel';
import { CategoryBadge, TypeBadge, TypeSelector } from './category-panel-parts';
import { sendJson } from '@/lib/send-json';

export function CategoriesPanel() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('violet');
  const [newType, setNewType] = useState<CategoryType>('task');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editType, setEditType] = useState<CategoryType>('task');
  const [activeId, setActiveId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [newSubColor, setNewSubColor] = useState('gray');

  const parentCategories = categories.filter((c) => c.parent_id === null);
  const getChildren = (parentId: number) =>
    categories.filter((c) => c.parent_id === parentId).sort((a, b) => a.sort_order - b.sort_order);

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/categories');
      if (res.ok) {
        const data = (await res.json()) as { data: CategoryRow[] };
        setCategories(data.data);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const saveOrder = useCallback(async (items: CategoryRow[]) => {
    const orders = items.map((c, i) => ({ id: c.id, sort_order: i + 1 }));
    try {
      await sendJson('/api/categories/reorder', 'POST', { orders });
    } catch {
      // ignore
    }
  }, []);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(Number(event.active.id));
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveId(null);
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      setCategories((prev) => {
        const parents = prev.filter((c) => c.parent_id === null);
        const children = prev.filter((c) => c.parent_id !== null);
        const oldIndex = parents.findIndex((c) => c.id === Number(active.id));
        const newIndex = parents.findIndex((c) => c.id === Number(over.id));
        const updatedParents = arrayMove(parents, oldIndex, newIndex);
        saveOrder(updatedParents);
        return [...updatedParents, ...children];
      });
    },
    [saveOrder],
  );

  const handleMoveUp = useCallback(
    (id: number, parentId: number | null = null) => {
      setCategories((prev) => {
        const siblings = prev.filter((c) => c.parent_id === parentId);
        const others = prev.filter((c) => c.parent_id !== parentId);
        const idx = siblings.findIndex((c) => c.id === id);
        if (idx <= 0) return prev;
        const updated = arrayMove(siblings, idx, idx - 1);
        saveOrder(updated);
        return [...others, ...updated].sort((a, b) => {
          if (a.parent_id === null && b.parent_id !== null) return -1;
          if (a.parent_id !== null && b.parent_id === null) return 1;
          return 0;
        });
      });
    },
    [saveOrder],
  );

  const handleMoveDown = useCallback(
    (id: number, parentId: number | null = null) => {
      setCategories((prev) => {
        const siblings = prev.filter((c) => c.parent_id === parentId);
        const others = prev.filter((c) => c.parent_id !== parentId);
        const idx = siblings.findIndex((c) => c.id === id);
        if (idx < 0 || idx >= siblings.length - 1) return prev;
        const updated = arrayMove(siblings, idx, idx + 1);
        saveOrder(updated);
        return [...others, ...updated].sort((a, b) => {
          if (a.parent_id === null && b.parent_id !== null) return -1;
          if (a.parent_id !== null && b.parent_id === null) return 1;
          return 0;
        });
      });
    },
    [saveOrder],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    try {
      const res = await sendJson('/api/categories', 'POST', {
        name: newName.trim(),
        color: newColor,
        type: newType,
      });
      if (res.ok) {
        setNewName('');
        setNewColor('violet');
        setNewType('task');
        await fetchCategories();
      } else {
        const data = (await res.json()) as { error?: string };
        alert(data.error ?? '카테고리 추가 실패');
      }
    } catch {
      alert('카테고리 추가에 실패했어');
    }
  };

  const handleUpdate = async (id: number) => {
    if (!editName.trim()) return;

    // 하위 카테고리는 유형을 고르는 칸이 없고 상위 유형을 따르므로 type을 보내지 않는다
    const isTopLevel = categories.find((c) => c.id === id)?.parent_id == null;
    try {
      const res = await sendJson(`/api/categories/${id}`, 'PATCH', {
        name: editName.trim(),
        color: editColor,
        ...(isTopLevel ? { type: editType } : {}),
      });
      if (res.ok) {
        setEditingId(null);
        await fetchCategories();
      } else {
        const data = (await res.json()) as { error?: string };
        alert(data.error ?? '카테고리 수정 실패');
      }
    } catch {
      alert('카테고리 수정에 실패했어');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(`'${categories.find((c) => c.id === id)?.name}' 카테고리를 삭제할까?`)) return;

    try {
      const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchCategories();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        alert(data.error ?? '카테고리 삭제에 실패했어');
      }
    } catch {
      alert('카테고리 삭제에 실패했어');
    }
  };

  const handleCreateSub = async (parentId: number) => {
    if (!newSubName.trim()) return;
    try {
      const res = await sendJson('/api/categories', 'POST', {
        name: newSubName.trim(),
        color: newSubColor,
        parent_id: parentId,
      });
      if (res.ok) {
        setNewSubName('');
        setNewSubColor('gray');
        await fetchCategories();
      } else {
        const data = (await res.json()) as { error?: string };
        alert(data.error ?? '하위 카테고리 추가 실패');
      }
    } catch {
      alert('하위 카테고리 추가에 실패했어');
    }
  };

  const startEdit = (cat: CategoryRow) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.color);
    setEditType(cat.type ?? 'task');
  };

  const activeCat = activeId ? categories.find((c) => c.id === activeId) : null;

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4">
        <div className="mb-6 h-20 animate-pulse rounded-card bg-surface-muted" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="mb-2 h-14 animate-pulse rounded-card bg-surface-muted" />
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="border-b border-border bg-surface px-4 py-3">
        <div className="mx-auto w-full max-w-3xl">
          <h2 className="text-lg font-bold text-text">카테고리 관리</h2>
          <p className="mt-0.5 text-xs text-text-subtle">순서를 변경하면 일정에도 반영돼</p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl p-4">
        {/* 새 카테고리 추가 */}
        <form
          onSubmit={handleCreate}
          className="mb-6 rounded-card border border-border bg-surface p-4"
        >
          <h3 className="mb-3 text-sm font-semibold text-text">카테고리 추가</h3>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="카테고리 이름"
                className="h-9 w-full rounded-control border border-border-strong bg-surface text-text placeholder:text-text-subtle focus:border-text focus:shadow-[0_0_0_3px_var(--selected)] focus:outline-none px-3 text-sm"
              />
            </div>
            <TypeSelector value={newType} onChange={setNewType} />
            <ColorPicker
              value={newColor}
              onChange={setNewColor}
              previewLabel={newName.trim() || '카테고리'}
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-fg transition hover:opacity-90 disabled:opacity-45"
            >
              추가
            </button>
          </div>
        </form>

        {/* 카테고리 목록 — 데스크탑 DnD */}
        <div className="hidden md:block">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={parentCategories.map((c) => c.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {parentCategories.map((cat) => {
                  const children = getChildren(cat.id);
                  const isExpanded = expandedId === cat.id;
                  return (
                    <div key={cat.id}>
                      <SortableCategoryItem
                        cat={cat}
                        isEditing={editingId === cat.id}
                        editName={editName}
                        editColor={editColor}
                        editType={editType}
                        onEditNameChange={setEditName}
                        onEditColorChange={setEditColor}
                        onEditTypeChange={setEditType}
                        onStartEdit={startEdit}
                        onSaveEdit={handleUpdate}
                        onCancelEdit={() => setEditingId(null)}
                        onDelete={handleDelete}
                        childCount={children.length}
                        isExpanded={isExpanded}
                        onToggleExpand={() => setExpandedId(isExpanded ? null : cat.id)}
                      />
                      {isExpanded && (
                        <SubcategoryPanel
                          parentId={cat.id}
                          children={children}
                          editingId={editingId}
                          editName={editName}
                          editColor={editColor}
                          onEditNameChange={setEditName}
                          onEditColorChange={setEditColor}
                          onStartEdit={startEdit}
                          onSaveEdit={handleUpdate}
                          onCancelEdit={() => setEditingId(null)}
                          onDelete={handleDelete}
                          onMoveUp={(id) => handleMoveUp(id, cat.id)}
                          onMoveDown={(id) => handleMoveDown(id, cat.id)}
                          newSubName={newSubName}
                          newSubColor={newSubColor}
                          onNewSubNameChange={setNewSubName}
                          onNewSubColorChange={setNewSubColor}
                          onCreateSub={handleCreateSub}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </SortableContext>
            <DragOverlay>
              {activeCat && (
                <div className="rounded-card border border-border-strong bg-surface p-3 shadow-elevated">
                  <CategoryBadge name={activeCat.name} colorKey={activeCat.color} />
                </div>
              )}
            </DragOverlay>
          </DndContext>
        </div>

        {/* 카테고리 목록 — 모바일 (화살표 버튼) */}
        <div className="space-y-2 md:hidden">
          {parentCategories.map((cat, idx) => {
            const isEditing = editingId === cat.id;
            const children = getChildren(cat.id);
            const isExpanded = expandedId === cat.id;

            return (
              <div key={cat.id}>
                <div className="flex items-center gap-2 rounded-card border border-border bg-surface p-3">
                  {/* 순서 변경 버튼 */}
                  <div className="flex shrink-0 flex-col gap-0.5">
                    <button
                      onClick={() => handleMoveUp(cat.id)}
                      disabled={idx === 0}
                      className="rounded p-0.5 text-text-muted transition hover:bg-surface-muted hover:text-text disabled:opacity-20"
                      aria-label="위로 이동"
                    >
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M5 15l7-7 7 7"
                        />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleMoveDown(cat.id)}
                      disabled={idx === parentCategories.length - 1}
                      className="rounded p-0.5 text-text-muted transition hover:bg-surface-muted hover:text-text disabled:opacity-20"
                      aria-label="아래로 이동"
                    >
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    </button>
                  </div>

                  {isEditing ? (
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-control border border-border-strong bg-surface text-text placeholder:text-text-subtle focus:border-text focus:shadow-[0_0_0_3px_var(--selected)] focus:outline-none px-3 text-sm"
                        autoFocus
                      />
                      <TypeSelector value={editType} onChange={setEditType} />
                      <ColorPicker
                        value={editColor}
                        onChange={setEditColor}
                        previewLabel={editName.trim() || '카테고리'}
                      />
                      <button
                        onClick={() => handleUpdate(cat.id)}
                        className="rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg hover:opacity-90 disabled:opacity-45"
                      >
                        저장
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="rounded-control px-3 py-1.5 text-xs text-text-muted hover:bg-surface-muted hover:text-text"
                      >
                        취소
                      </button>
                    </div>
                  ) : (
                    <>
                      <CategoryBadge name={cat.name} colorKey={cat.color} />
                      <TypeBadge type={cat.type} />
                      {children.length > 0 && (
                        <span className="text-xs text-text-subtle">{children.length}</span>
                      )}
                      <div className="flex-1" />
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : cat.id)}
                        className="rounded-control px-2 py-1.5 text-xs text-text-muted hover:bg-surface-muted hover:text-text"
                      >
                        {isExpanded ? '접기' : '펼치기'}
                      </button>
                      <button
                        onClick={() => startEdit(cat)}
                        className="rounded-control px-3 py-1.5 text-xs text-text-muted hover:bg-surface-muted hover:text-text"
                      >
                        수정
                      </button>
                      <button
                        onClick={() => handleDelete(cat.id)}
                        className="rounded-control px-3 py-1.5 text-xs text-danger hover:bg-surface-muted"
                      >
                        삭제
                      </button>
                    </>
                  )}
                </div>
                {isExpanded && (
                  <SubcategoryPanel
                    parentId={cat.id}
                    children={children}
                    editingId={editingId}
                    editName={editName}
                    editColor={editColor}
                    onEditNameChange={setEditName}
                    onEditColorChange={setEditColor}
                    onStartEdit={startEdit}
                    onSaveEdit={handleUpdate}
                    onCancelEdit={() => setEditingId(null)}
                    onDelete={handleDelete}
                    onMoveUp={(id) => handleMoveUp(id, cat.id)}
                    onMoveDown={(id) => handleMoveDown(id, cat.id)}
                    newSubName={newSubName}
                    newSubColor={newSubColor}
                    onNewSubNameChange={setNewSubName}
                    onNewSubColorChange={setNewSubColor}
                    onCreateSub={handleCreateSub}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import {
  DELETE_REASONS,
  type DeleteReason,
  type DeleteReasonCategory,
} from '@/features/schedule/lib/delete-reasons';

interface DeleteReasonModalProps {
  open: boolean;
  onClose: () => void;
  /** 사유와 함께 실제 삭제 실행. 삭제 확인은 이 모달이 유일한 지점 */
  onConfirm: (reason: DeleteReason) => Promise<void>;
  /** 반복 일정의 회차를 지울 때 이 날짜만 지운다고 알린다 (#708) */
  isOccurrence?: boolean;
}

export function DeleteReasonModal({
  open,
  onClose,
  onConfirm,
  isOccurrence = false,
}: DeleteReasonModalProps) {
  const [category, setCategory] = useState<DeleteReasonCategory | null>(null);
  const [text, setText] = useState('');
  const [deleting, setDeleting] = useState(false);

  // 열릴 때마다 초기화
  useEffect(() => {
    if (open) {
      setCategory(null);
      setText('');
      setDeleting(false);
    }
  }, [open]);

  const needText = category === 'other';
  const canSubmit = category !== null && (!needText || text.trim().length > 0) && !deleting;

  const handleConfirm = async () => {
    if (category === null || !canSubmit) return;
    setDeleting(true);
    try {
      await onConfirm({ category, text: text.trim() || null });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="일정 삭제">
      <div className="space-y-4">
        {isOccurrence && (
          <p className="rounded-lg bg-surface-muted px-3 py-2 text-[12.5px] text-text-muted">
            이 날짜 회차만 지워. 반복 전체를 끝내려면 수정 화면에서 반복 끝내기를 눌러.
          </p>
        )}
        <p className="text-sm text-text-muted">왜 삭제하는지 남겨두면 나중에 패턴 분석에 쓰여.</p>

        <div className="flex flex-col gap-1.5">
          {DELETE_REASONS.map((r) => (
            <label
              key={r.value}
              className={`flex cursor-pointer items-center gap-2.5 rounded-control border px-3 py-2.5 transition ${
                category === r.value
                  ? 'border-[color-mix(in_srgb,var(--danger)_45%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_7%,var(--surface))]'
                  : 'border-border hover:bg-surface-muted'
              }`}
            >
              <input
                type="radio"
                name="delete-reason"
                value={r.value}
                checked={category === r.value}
                onChange={() => setCategory(r.value)}
                className="m-0 h-4 w-4 accent-[var(--danger)]"
              />
              <span className="text-[13.5px] text-text">{r.label}</span>
            </label>
          ))}
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={300}
          placeholder={needText ? '무슨 일인지 적어줘' : '덧붙일 메모 (선택)'}
          className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-subtle focus:border-text focus:shadow-[0_0_0_3px_var(--selected)] focus:outline-none"
        />

        <div className="flex gap-2">
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="rounded-control px-4 py-2.5 text-sm font-medium text-text-muted transition hover:bg-surface-muted"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canSubmit}
            className="rounded-control bg-danger px-5 py-2.5 text-sm font-medium text-danger-fg transition hover:opacity-90 disabled:opacity-45"
          >
            {deleting ? '삭제중...' : '삭제'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

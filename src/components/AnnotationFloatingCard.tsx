import React, { useEffect, useMemo, useRef } from 'react';
import type {
  NvlAnnotationKind,
  ResolvedNvlAnnotation,
} from '../nvl-core/index.ts';
import type { PeekAnchorRect } from './CharacterReferencePeek.tsx';

interface AnnotationFloatingCardProps {
  annotation: ResolvedNvlAnnotation;
  anchor: PeekAnchorRect;
  onAccept: (ann: ResolvedNvlAnnotation) => void;
  onDismiss: (ann: ResolvedNvlAnnotation) => void;
  onClose: () => void;
}

export function getAnnotationKindLabel(kind: NvlAnnotationKind): string {
  switch (kind) {
    case 'typo':
      return '字词勘误';
    case 'polish':
      return '语句润色';
    case 'plot':
      return '剧情讨论';
  }
}

export const AnnotationFloatingCard: React.FC<AnnotationFloatingCardProps> = ({
  annotation,
  anchor,
  onAccept,
  onDismiss,
  onClose,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        // 若点击的是另一处批注标记，交由编辑器/阅读器自身的点击回调接管切换
        if (
          e.target instanceof HTMLElement &&
          e.target.closest('[data-ann-id]')
        ) {
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [onClose]);

  const posStyle = useMemo<React.CSSProperties>(() => {
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const cardW = 340;
    const estH = annotation.suggestion !== undefined ? 172 : 128;

    const left = Math.max(16, Math.min(anchor.x - 12, winW - cardW - 16));
    const flipAbove = winH - anchor.bottom < estH + 20 && anchor.top > estH + 20;

    if (flipAbove) {
      return {
        left,
        bottom: Math.max(12, winH - anchor.top + 8),
      };
    }
    return {
      left,
      top: Math.min(winH - estH - 12, anchor.bottom + 8),
    };
  }, [anchor, annotation.suggestion]);

  return (
    <div
      ref={cardRef}
      className="nvl-ann-card"
      style={posStyle}
      data-testid="nvl-annotation-card"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="nvl-ann-card-top">
        <span className={`nvl-ann-badge kind-${annotation.kind}`}>
          {getAnnotationKindLabel(annotation.kind)}
        </span>
        <span className="nvl-ann-author">
          {annotation.author} · L{annotation.lineNumber}
        </span>
      </div>

      {annotation.suggestion !== undefined ? (
        <div className="nvl-ann-diff">
          <span className="nvl-ann-del">{annotation.quote}</span>
          <span className="nvl-ann-arrow">→</span>
          <span className="nvl-ann-ins">
            {annotation.suggestion || '（建议删除）'}
          </span>
        </div>
      ) : (
        <div className="nvl-ann-diff">
          <span style={{ color: 'var(--text-1)' }}>「{annotation.quote}」</span>
        </div>
      )}

      <div className="nvl-ann-comment">{annotation.comment}</div>

      <div className="nvl-ann-actions">
        <button
          type="button"
          className="nvl-mini-btn"
          onClick={() => onDismiss(annotation)}
        >
          {annotation.kind === 'plot' ? '已阅移除' : '忽略'}
        </button>
        {annotation.suggestion !== undefined && (
          <button
            type="button"
            className="nvl-ann-accept-btn"
            onClick={() => onAccept(annotation)}
          >
            采纳替换
          </button>
        )}
      </div>
    </div>
  );
};

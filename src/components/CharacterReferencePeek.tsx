import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  NvlCharacterContextItem,
  NvlCharacterReferenceReport,
} from '../nvl-core/index.ts';

export interface PeekAnchorRect {
  x: number;
  top: number;
  bottom: number;
}

interface CharacterReferencePeekProps {
  report: NvlCharacterReferenceReport;
  currentFileId: string;
  initialFileId: string;
  initialFromOffset?: number;
  anchor: PeekAnchorRect | null;
  docked: boolean;
  onToggleDocked: () => void;
  onJumpToOccurrence: (item: NvlCharacterContextItem) => void;
  onClose: () => void;
}

export const CharacterReferencePeek: React.FC<CharacterReferencePeekProps> = ({
  report,
  currentFileId,
  initialFileId,
  initialFromOffset,
  anchor,
  docked,
  onToggleDocked,
  onJumpToOccurrence,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const detailListRef = useRef<HTMLDivElement | null>(null);

  // 初始化选中的章节与具体出场条目（优先定位到刚刚 Cmd+点击 的那一处）
  const initialSelection = useMemo(() => {
    const groupIdx = Math.max(
      0,
      report.groups.findIndex((g) => g.fileId === initialFileId)
    );
    const group = report.groups[groupIdx];
    if (!group) return { groupIdx: 0, itemIdx: 0 };

    let itemIdx = 0;
    if (typeof initialFromOffset === 'number') {
      const exact = group.items.findIndex(
        (it) =>
          initialFromOffset >= it.from - 2 && initialFromOffset <= it.to + 2
      );
      if (exact !== -1) itemIdx = exact;
    }
    return { groupIdx, itemIdx };
  }, [report, initialFileId, initialFromOffset]);

  const [selectedGroupIdx, setSelectedGroupIdx] = useState(
    initialSelection.groupIdx
  );
  const [selectedItemIdx, setSelectedItemIdx] = useState(
    initialSelection.itemIdx
  );

  // 当切换查询的角色或点击新位置时同步焦点
  useEffect(() => {
    setSelectedGroupIdx(initialSelection.groupIdx);
    setSelectedItemIdx(initialSelection.itemIdx);
  }, [initialSelection]);

  const activeGroup =
    report.groups[selectedGroupIdx] ?? report.groups[0] ?? null;
  const activeItems = activeGroup?.items ?? [];

  // 确保焦点条目滚入可视区域
  useEffect(() => {
    const listEl = detailListRef.current;
    if (!listEl) return;
    const activeEl = listEl.querySelector<HTMLElement>(
      '.nvl-peek-item.is-expanded'
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedGroupIdx, selectedItemIdx]);

  // 键盘导航：↑/↓ 切换前后文焦点（自动跨章衔接到下一章），←/→ 切章节，Enter 跳转，Esc 关闭
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (report.groups.length === 0) return;

      // 在常驻侧栏模式下，只有鼠标焦点不在编辑器输入时才拦截方向键，避免干扰正常码字
      if (docked) {
        const activeTag = document.activeElement;
        if (activeTag?.closest('.cm-content')) {
          return;
        }
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (selectedItemIdx + 1 < activeItems.length) {
          setSelectedItemIdx(selectedItemIdx + 1);
        } else if (selectedGroupIdx + 1 < report.groups.length) {
          setSelectedGroupIdx(selectedGroupIdx + 1);
          setSelectedItemIdx(0);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (selectedItemIdx - 1 >= 0) {
          setSelectedItemIdx(selectedItemIdx - 1);
        } else if (selectedGroupIdx - 1 >= 0) {
          const prevGroup = report.groups[selectedGroupIdx - 1];
          setSelectedGroupIdx(selectedGroupIdx - 1);
          setSelectedItemIdx(Math.max(0, prevGroup.items.length - 1));
        }
      } else if (e.key === 'ArrowLeft') {
        if (!docked) {
          e.preventDefault();
          e.stopPropagation();
          if (selectedGroupIdx > 0) {
            setSelectedGroupIdx(selectedGroupIdx - 1);
            setSelectedItemIdx(0);
          }
        }
      } else if (e.key === 'ArrowRight') {
        if (!docked) {
          e.preventDefault();
          e.stopPropagation();
          if (selectedGroupIdx + 1 < report.groups.length) {
            setSelectedGroupIdx(selectedGroupIdx + 1);
            setSelectedItemIdx(0);
          }
        }
      } else if (e.key === 'Enter') {
        if (!docked) {
          e.preventDefault();
          e.stopPropagation();
          const item = activeItems[selectedItemIdx];
          if (item) {
            onJumpToOccurrence(item);
          }
        }
      }
    };

    const onMouseDownOutside = (e: MouseEvent) => {
      if (docked) return;
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDownOutside, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDownOutside, true);
    };
  }, [
    activeItems,
    docked,
    onClose,
    onJumpToOccurrence,
    report.groups,
    selectedGroupIdx,
    selectedItemIdx,
  ]);

  // 计算浮窗坐标：严格限高 296px、限宽 544px，下方空间不足时自动翻转至点击行上方，绝不遮挡当前行
  const floatingStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (docked) return undefined;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const cardW = Math.min(544, winW - 32);
    const cardH = 296;

    const rawX = anchor ? anchor.x - 36 : (winW - cardW) / 2;
    const left = Math.max(16, Math.min(rawX, winW - cardW - 16));

    if (!anchor) {
      return { width: cardW, left, top: 88 };
    }

    const spaceBelow = winH - anchor.bottom;
    const flipAbove = spaceBelow < cardH + 20 && anchor.top > cardH + 20;

    if (flipAbove) {
      return {
        width: cardW,
        left,
        bottom: Math.max(12, winH - anchor.top + 8),
      };
    }
    return {
      width: cardW,
      left,
      top: Math.min(winH - cardH - 12, anchor.bottom + 8),
    };
  }, [anchor, docked]);

  const colorCls = `nvl-color-${report.colorIndex}`;

  return (
    <div
      ref={containerRef}
      className={docked ? 'nvl-peek-docked' : 'nvl-peek-floating'}
      style={floatingStyle}
      data-testid="nvl-character-peek"
      onClick={(e) => e.stopPropagation()}
    >
      {/* 顶栏：角色主名 + 归并别名 + 出场总览 + 浮窗/侧栏一键变形 */}
      <div className="nvl-peek-header">
        <div className="nvl-peek-title-wrap">
          <span className={`nvl-char-token ${colorCls} nvl-peek-hero-name`}>
            {report.characterName}
          </span>
          {report.allAliases.length > 0 && (
            <span className="nvl-peek-aliases">
              含 {report.allAliases.join(' / ')}
            </span>
          )}
          <span className="nvl-peek-summary">
            {report.chapterCount} 章 · 共 {report.totalOccurrences} 处
          </span>
        </div>

        <div className="nvl-peek-header-actions">
          <button
            className="nvl-mini-btn"
            onClick={onToggleDocked}
            title={
              docked
                ? '切回跟随光标的紧凑浮卡'
                : '钉在窗口右侧常驻对照，完全不遮挡正文码字'
            }
          >
            {docked ? '❐ 浮卡' : '◫ 侧栏常驻'}
          </button>
          <button
            className="nvl-mini-btn"
            onClick={onClose}
            title="关闭 (Esc)"
          >
            ×
          </button>
        </div>
      </div>

      {/* 主体：左章目录 + 右侧手风琴焦点前后文 */}
      <div className={`nvl-peek-body${docked ? ' is-docked-layout' : ''}`}>
        {/* 左栏：出场章节脉络 */}
        <div className="nvl-peek-chapters" role="tablist">
          {report.groups.map((grp, gIdx) => {
            const isSelected = gIdx === selectedGroupIdx;
            const isCurrentEditing = grp.fileId === currentFileId;
            return (
              <button
                key={grp.fileId}
                type="button"
                className={`nvl-peek-chapter-tab${
                  isSelected ? ' is-active' : ''
                }`}
                onClick={() => {
                  setSelectedGroupIdx(gIdx);
                  setSelectedItemIdx(0);
                }}
                title={grp.chapterLabel}
              >
                <div className="nvl-peek-chapter-name">
                  {isCurrentEditing && (
                    <span
                      className="nvl-peek-current-dot"
                      title="当前打开章节"
                    />
                  )}
                  <span>{grp.chapterLabel}</span>
                </div>
                <div className="nvl-peek-chapter-badges">
                  {grp.isFirstAppearanceChapter && (
                    <span className="nvl-peek-first-badge">初见</span>
                  )}
                  <span className="nvl-peek-chapter-count">
                    {grp.items.length}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* 右栏：仅焦点条展开「前文·命中·后文」，其余保持单行 30px 紧凑摘要 */}
        <div ref={detailListRef} className="nvl-peek-details">
          {activeItems.map((item, idx) => {
            const isExpanded = idx === selectedItemIdx;

            if (!isExpanded) {
              return (
                <div
                  key={item.id}
                  className="nvl-peek-item is-compact"
                  onClick={() => setSelectedItemIdx(idx)}
                  onDoubleClick={() => onJumpToOccurrence(item)}
                  title="单击展开前后文，双击直接跳转"
                >
                  <span className="nvl-peek-lineno">L{item.lineNumber}</span>
                  <span className="nvl-peek-compact-text">
                    {item.compactPrefix}
                    <span className={`nvl-char-token ${colorCls}`}>
                      {item.compactMatch}
                    </span>
                    {item.compactSuffix}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                className="nvl-peek-item is-expanded"
                onDoubleClick={() => onJumpToOccurrence(item)}
              >
                <div className="nvl-peek-expanded-top">
                  <span className="nvl-peek-lineno">
                    第 {item.lineNumber} 行
                    {item.matchedText !== report.characterName
                      ? ` · 以「${item.matchedText}」出场`
                      : ''}
                  </span>
                  <button
                    type="button"
                    className="nvl-peek-jump-btn"
                    onClick={() => onJumpToOccurrence(item)}
                    title="跳转到该章对应位置 (Enter)"
                  >
                    前往 ↵
                  </button>
                </div>

                {item.beforeContext && (
                  <div className="nvl-peek-ctx-neighbor">
                    {item.beforeContext}
                  </div>
                )}

                <div className="nvl-peek-ctx-main">
                  {item.currentPrefix}
                  <span className={`nvl-char-token ${colorCls} is-spotlight`}>
                    {item.currentMatch}
                  </span>
                  {item.currentSuffix}
                </div>

                {item.afterContext && (
                  <div className="nvl-peek-ctx-neighbor">
                    {item.afterContext}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

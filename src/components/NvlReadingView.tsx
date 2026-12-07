import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  extractCleanCopyText,
  type NvlBlock,
  type NvlCharacter,
  type NvlCharacterOccurrence,
  type NvlCleanCopyResult,
  type NvlDocument,
  type ResolvedNvlAnnotation,
} from '../nvl-core/index.ts';
import type { PeekAnchorRect } from './CharacterReferencePeek.tsx';
import type {
  CmdClickCharacterPayload,
  JumpRequest,
} from './NvlLiveEditor.tsx';

interface NvlReadingViewProps {
  document: NvlDocument;
  annotations: ResolvedNvlAnnotation[];
  spotlightCharId: string | null;
  jumpRequest: JumpRequest | null;
  onToggleSpotlight: (charId: string) => void;
  onIgnoreCharacter: (charName: string) => void;
  onStepCharacterOccurrence: (charId: string, delta: 1 | -1) => void;
  onCmdClickCharacter?: (payload: CmdClickCharacterPayload) => void;
  onClickAnnotation?: (
    ann: ResolvedNvlAnnotation,
    anchor: PeekAnchorRect
  ) => void;
  onDoubleClickLine: (lineNumber: number, fromOffset: number) => void;
  onCleanCopy: (result: NvlCleanCopyResult) => void;
  onScrollTopChange?: (scrollTop: number) => void;
}

interface ActiveCardState {
  character: NvlCharacter;
  fromOffset: number;
  lineNumber: number;
  x: number;
  y: number;
  rectTop: number;
  rectBottom: number;
}

export const NvlReadingView: React.FC<NvlReadingViewProps> = ({
  document: nvlDoc,
  annotations,
  spotlightCharId,
  jumpRequest,
  onToggleSpotlight,
  onIgnoreCharacter,
  onStepCharacterOccurrence,
  onCmdClickCharacter,
  onClickAnnotation,
  onDoubleClickLine,
  onCleanCopy,
  onScrollTopChange,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [arrivalLine, setArrivalLine] = useState<number | null>(null);
  const [activeCard, setActiveCard] = useState<ActiveCardState | null>(null);

  const charById = useMemo(() => {
    const m = new Map<string, NvlCharacter>();
    for (const c of nvlDoc.characters) m.set(c.id, c);
    return m;
  }, [nvlDoc.characters]);

  const occByBlockId = useMemo(() => {
    const m = new Map<string, NvlCharacterOccurrence[]>();
    for (const occ of nvlDoc.occurrences) {
      const list = m.get(occ.blockId);
      if (list) list.push(occ);
      else m.set(occ.blockId, [occ]);
    }
    return m;
  }, [nvlDoc.occurrences]);

  // 响应跳转请求并平滑滚动到对应段落
  useEffect(() => {
    if (!jumpRequest || !scrollContainerRef.current) return;
    const targetEl = scrollContainerRef.current.querySelector<HTMLElement>(
      `[data-line="${jumpRequest.lineNumber}"]`
    );
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setArrivalLine(jumpRequest.lineNumber);
      const timer = window.setTimeout(() => setArrivalLine(null), 1500);
      return () => window.clearTimeout(timer);
    }
  }, [jumpRequest]);

  // 点击空白处收起迷你角色卡
  useEffect(() => {
    if (!activeCard) return;
    const close = () => setActiveCard(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [activeCard]);

  const annByBlockId = useMemo(() => {
    const m = new Map<string, ResolvedNvlAnnotation[]>();
    for (const ann of annotations) {
      const list = m.get(ann.blockId);
      if (list) list.push(ann);
      else m.set(ann.blockId, [ann]);
    }
    return m;
  }, [annotations]);

  const renderHighlightedBody = (block: NvlBlock) => {
    const text = block.bodyText;
    const blockOccs = occByBlockId.get(block.id) ?? [];
    const blockAnns = annByBlockId.get(block.id) ?? [];

    if (blockOccs.length === 0 && blockAnns.length === 0) {
      return text;
    }

    // 使用区间端点切分法同时无损支持「角色着色」与「跨词 AI 批注标线」的重叠渲染
    const pointsSet = new Set<number>([0, text.length]);
    for (const occ of blockOccs) {
      const s = Math.max(0, Math.min(text.length, occ.from - block.bodyFrom));
      const e = Math.max(0, Math.min(text.length, occ.to - block.bodyFrom));
      pointsSet.add(s);
      pointsSet.add(e);
    }
    for (const ann of blockAnns) {
      const s = Math.max(0, Math.min(text.length, ann.from - block.bodyFrom));
      const e = Math.max(0, Math.min(text.length, ann.to - block.bodyFrom));
      pointsSet.add(s);
      pointsSet.add(e);
    }

    const points = Array.from(pointsSet).sort((a, b) => a - b);
    const nodes: React.ReactNode[] = [];

    for (let i = 0; i < points.length - 1; i++) {
      const segStart = points[i];
      const segEnd = points[i + 1];
      if (segEnd <= segStart) continue;

      const absStart = block.bodyFrom + segStart;
      const absEnd = block.bodyFrom + segEnd;
      const sliceText = text.slice(segStart, segEnd);

      const hitOcc = blockOccs.find(
        (o) => absStart >= o.from && absEnd <= o.to
      );
      const hitAnn = blockAnns.find(
        (a) => absStart >= a.from && absEnd <= a.to
      );

      let inner: React.ReactNode = sliceText;

      if (hitOcc) {
        const character = charById.get(hitOcc.characterId);
        const colorIdx = character?.colorIndex ?? 0;
        let cls = `nvl-char-token is-clickable nvl-color-${colorIdx}`;
        if (spotlightCharId) {
          cls +=
            hitOcc.characterId === spotlightCharId
              ? ' is-spotlight'
              : ' is-dimmed';
        }
        inner = (
          <span
            key={`c-${segStart}`}
            className={cls}
            data-char-id={hitOcc.characterId}
            onClick={(e) => {
              if (!character) return;
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              if ((e.metaKey || e.ctrlKey) && onCmdClickCharacter) {
                setActiveCard(null);
                onCmdClickCharacter({
                  characterName: character.name,
                  fromOffset: hitOcc.from,
                  lineNumber: hitOcc.lineNumber,
                  anchor: {
                    x: rect.left,
                    top: rect.top,
                    bottom: rect.bottom,
                  },
                });
                return;
              }
              setActiveCard({
                character,
                fromOffset: hitOcc.from,
                lineNumber: hitOcc.lineNumber,
                x: Math.min(rect.left, window.innerWidth - 330),
                y: rect.bottom + 8,
                rectTop: rect.top,
                rectBottom: rect.bottom,
              });
            }}
          >
            {inner}
          </span>
        );
      }

      if (hitAnn) {
        inner = (
          <span
            key={`a-${segStart}`}
            className={`nvl-ann-mark kind-${hitAnn.kind}`}
            data-ann-id={hitAnn.id}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey) return;
              e.stopPropagation();
              setActiveCard(null);
              const rect = e.currentTarget.getBoundingClientRect();
              onClickAnnotation?.(hitAnn, {
                x: rect.left,
                top: rect.top,
                bottom: rect.bottom,
              });
            }}
          >
            {inner}
          </span>
        );
      }

      nodes.push(<React.Fragment key={`seg-${segStart}`}>{inner}</React.Fragment>);
    }

    return nodes;
  };

  const handleCopy = (e: React.ClipboardEvent<HTMLElement>) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;

    // 若全选整个阅读视图，直接采用 nvl-core 标准净稿生成器，确保段间无多余空行且 100% 适配作家助手
    const readerEl = e.currentTarget;
    const selectedStr = sel.toString();
    if (selectedStr.length > 0 && readerEl.textContent) {
      const fullClean = extractCleanCopyText(nvlDoc.rawText);
      // 判断是否接近全选（>= 92% 净文本长度）
      if (selectedStr.replace(/\s+/g, '').length >= fullClean.cleanText.replace(/\s+/g, '').length * 0.92) {
        e.preventDefault();
        e.clipboardData.setData('text/plain', fullClean.cleanText);
        onCleanCopy(fullClean);
      }
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      className="nvl-workspace-scroll"
      onScroll={(e) => {
        setActiveCard(null);
        onScrollTopChange?.(e.currentTarget.scrollTop);
      }}
    >
      <article
        className="nvl-reader"
        onCopy={handleCopy}
        data-testid="nvl-reading-view"
      >
        {nvlDoc.blocks.map((block) => {
          // 阅读态彻底隐身 Frontmatter 与所有整行 // 作者暗注
          if (
            block.kind === 'frontmatter' ||
            block.kind === 'comment_line' ||
            block.kind === 'empty'
          ) {
            return null;
          }

          const arrivalCls =
            arrivalLine === block.lineNumber ? ' is-jump-arrival' : '';

          if (block.kind === 'scene_break') {
            return (
              <div
                key={block.id}
                data-line={block.lineNumber}
                className={`nvl-read-block nvl-read-scene-break${arrivalCls}`}
              >
                · · ·
              </div>
            );
          }

          if (block.kind === 'volume') {
            return (
              <div
                key={block.id}
                data-line={block.lineNumber}
                className={`nvl-read-block nvl-read-volume${arrivalCls}`}
                onDoubleClick={() =>
                  onDoubleClickLine(block.lineNumber, block.bodyFrom)
                }
              >
                {renderHighlightedBody(block)}
              </div>
            );
          }

          if (block.kind === 'chapter') {
            return (
              <h1
                key={block.id}
                data-line={block.lineNumber}
                className={`nvl-read-block nvl-read-chapter${arrivalCls}`}
                onDoubleClick={() =>
                  onDoubleClickLine(block.lineNumber, block.bodyFrom)
                }
              >
                {renderHighlightedBody(block)}
              </h1>
            );
          }

          if (block.kind === 'section') {
            return (
              <h2
                key={block.id}
                data-line={block.lineNumber}
                className={`nvl-read-block nvl-read-section${arrivalCls}`}
                onDoubleClick={() =>
                  onDoubleClickLine(block.lineNumber, block.bodyFrom)
                }
              >
                {renderHighlightedBody(block)}
              </h2>
            );
          }

          // 普通正文段落：去除段首手敲全角空格后统一由 CSS text-indent: 2em 渲染
          const displayBlock: NvlBlock = block.bodyText.startsWith('\u3000')
            ? {
                ...block,
                bodyText: block.bodyText.replace(/^\u3000+/, ''),
                bodyFrom:
                  block.bodyFrom +
                  (block.bodyText.match(/^\u3000+/)?.[0].length ?? 0),
              }
            : block;

          const blockAnns = annByBlockId.get(block.id);
          const annCls =
            blockAnns && blockAnns.length > 0
              ? ` has-ann ann-${
                  blockAnns.some((a) => a.kind === 'typo')
                    ? 'typo'
                    : blockAnns.some((a) => a.kind === 'polish')
                      ? 'polish'
                      : 'plot'
                }`
              : '';

          return (
            <p
              key={block.id}
              data-line={block.lineNumber}
              className={`nvl-read-block nvl-read-para${arrivalCls}${annCls}`}
              title="双击可在此段原地编辑"
              onDoubleClick={() =>
                onDoubleClickLine(block.lineNumber, block.bodyFrom)
              }
            >
              {renderHighlightedBody(displayBlock)}
            </p>
          );
        })}
      </article>

      {activeCard && (
        <div
          className="nvl-inline-card"
          style={{ left: activeCard.x, top: activeCard.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <span
            className="nvl-color-dot"
            style={{ background: activeCard.character.color.lightText }}
          />
          <strong>{activeCard.character.name}</strong>
          <span style={{ color: 'var(--text-3)' }}>
            {activeCard.character.count} 处
          </span>
          <button
            className="nvl-mini-btn"
            onClick={() =>
              onStepCharacterOccurrence(activeCard.character.id, -1)
            }
            title="上一处出场"
          >
            ↑
          </button>
          <button
            className="nvl-mini-btn"
            onClick={() =>
              onStepCharacterOccurrence(activeCard.character.id, 1)
            }
            title="下一处出场"
          >
            ↓
          </button>
          <button
            className="nvl-mini-btn"
            onClick={() => onToggleSpotlight(activeCard.character.id)}
          >
            {spotlightCharId === activeCard.character.id ? '取消聚光' : '聚光'}
          </button>
          {onCmdClickCharacter && (
            <button
              className="nvl-mini-btn"
              onClick={() => {
                onCmdClickCharacter({
                  characterName: activeCard.character.name,
                  fromOffset: activeCard.fromOffset,
                  lineNumber: activeCard.lineNumber,
                  anchor: {
                    x: activeCard.x,
                    top: activeCard.rectTop,
                    bottom: activeCard.rectBottom,
                  },
                });
                setActiveCard(null);
              }}
              title="查看跨章节出场脉络与前后文 (⌘+点击)"
            >
              跨章脉络
            </button>
          )}
          <button
            className="nvl-mini-btn danger"
            onClick={() => {
              onIgnoreCharacter(activeCard.character.name);
              setActiveCard(null);
            }}
            title="将此词标记为非角色并写入 ignore"
          >
            排除
          </button>
        </div>
      )}
    </div>
  );
};

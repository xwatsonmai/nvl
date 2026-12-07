import React, { useEffect, useRef } from 'react';
import {
  Compartment,
  EditorState,
  Range,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  drawSelection,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
  extractCleanCopyText,
  parseNvlDocument,
  resolveAnnotationsForDocument,
  type NvlAnnotationInput,
  type NvlCleanCopyResult,
  type NvlDocument,
  type ResolvedNvlAnnotation,
} from '../nvl-core/index.ts';
import type { PeekAnchorRect } from './CharacterReferencePeek.tsx';

export interface JumpRequest {
  from: number;
  lineNumber: number;
  seq: number;
}

export interface CmdClickCharacterPayload {
  characterName: string;
  fromOffset: number;
  lineNumber: number;
  anchor: PeekAnchorRect;
}

interface NvlLiveEditorProps {
  docKey: string;
  value: string;
  mode: 'write' | 'source';
  spotlightCharId: string | null;
  externalAnnotations: NvlAnnotationInput[];
  jumpRequest: JumpRequest | null;
  onChange: (nextValue: string) => void;
  onCleanCopy: (result: NvlCleanCopyResult) => void;
  onCmdClickCharacter?: (payload: CmdClickCharacterPayload) => void;
  onClickAnnotation?: (
    ann: ResolvedNvlAnnotation,
    anchor: PeekAnchorRect
  ) => void;
  onSelectionQuoteChange?: (quote: string) => void;
  onScrollTopChange?: (scrollTop: number) => void;
}

interface DecorationMetaPayload {
  spotlightCharId: string | null;
  arrivalLine: number | null;
  externalAnnotations: NvlAnnotationInput[];
}

const setNvlDecorMeta = StateEffect.define<DecorationMetaPayload>();

function buildNvlDecorations(
  rawText: string,
  stateDocLines: number,
  getLineAtOffset: (pos: number) => { from: number; number: number },
  getLineByNumber: (lineNo: number) => { from: number },
  spotlightCharId: string | null,
  arrivalLine: number | null,
  externalAnnotations: NvlAnnotationInput[]
): DecorationSet {
  const parsed: NvlDocument = parseNvlDocument(rawText);
  const resolvedAnns = resolveAnnotationsForDocument(
    parsed,
    externalAnnotations
  );
  const ranges: Array<Range<Decoration>> = [];

  const lineAnnKindMap = new Map<number, string>();
  for (const ann of resolvedAnns) {
    // 优先级：typo > polish > plot 页边点颜色
    const prev = lineAnnKindMap.get(ann.lineNumber);
    if (!prev || ann.kind === 'typo' || (ann.kind === 'polish' && prev === 'plot')) {
      lineAnnKindMap.set(ann.lineNumber, ann.kind);
    }
  }

  const charColorMap = new Map<string, number>();
  for (const ch of parsed.characters) {
    charColorMap.set(ch.id, ch.colorIndex);
  }

  for (const block of parsed.blocks) {
    if (block.kind === 'frontmatter' && parsed.frontmatter.rawRange) {
      const startL = parsed.frontmatter.rawRange.startLine;
      const endL = Math.min(parsed.frontmatter.rawRange.endLine, stateDocLines);
      for (let ln = startL; ln <= endL; ln++) {
        const lineObj = getLineByNumber(ln);
        let cls = 'cm-nvl-frontmatter';
        if (ln === startL) cls += ' cm-nvl-frontmatter-start';
        if (ln === endL) cls += ' cm-nvl-frontmatter-end';
        ranges.push(Decoration.line({ class: cls }).range(lineObj.from));
      }
      continue;
    }

    if (block.lineNumber < 1 || block.lineNumber > stateDocLines) continue;
    const lineObj = getLineByNumber(block.lineNumber);

    let lineClass = '';
    switch (block.kind) {
      case 'volume':
        lineClass = 'cm-nvl-volume';
        break;
      case 'chapter':
        lineClass = 'cm-nvl-chapter';
        break;
      case 'section':
        lineClass = 'cm-nvl-section';
        break;
      case 'scene_break':
        lineClass = 'cm-nvl-scene-break';
        break;
      case 'comment_line':
        lineClass = 'cm-nvl-comment-line';
        break;
      case 'paragraph': {
        // 若原文段首已经手敲了全角空格，则不再叠加 2em 首行缩进
        const hasFullWidthIndent = block.rawText.startsWith('\u3000');
        lineClass = hasFullWidthIndent
          ? 'cm-nvl-para-preindented'
          : 'cm-nvl-para';
        break;
      }
      default:
        break;
    }

    if (arrivalLine && block.lineNumber === arrivalLine) {
      lineClass = lineClass
        ? `${lineClass} cm-nvl-jump-arrival`
        : 'cm-nvl-jump-arrival';
    }

    const annKindOnLine = lineAnnKindMap.get(block.lineNumber);
    if (annKindOnLine) {
      const annLineCls = `cm-nvl-has-ann ann-${annKindOnLine}`;
      lineClass = lineClass ? `${lineClass} ${annLineCls}` : annLineCls;
    }

    if (lineClass) {
      ranges.push(Decoration.line({ class: lineClass }).range(lineObj.from));
    }

    // 淡化可选的 `# ` 标题前缀
    if (
      (block.kind === 'volume' ||
        block.kind === 'chapter' ||
        block.kind === 'section') &&
      block.bodyFrom > block.from
    ) {
      const prefixSlice = rawText.slice(block.from, block.bodyFrom);
      if (prefixSlice.includes('#')) {
        ranges.push(
          Decoration.mark({ class: 'cm-nvl-hash-muted' }).range(
            block.from,
            block.bodyFrom
          )
        );
      }
    }

    // 行尾作者暗注着色
    if (block.inlineComment && block.inlineComment.to > block.inlineComment.markerFrom) {
      ranges.push(
        Decoration.mark({ class: 'cm-nvl-inline-comment' }).range(
          block.inlineComment.markerFrom,
          block.inlineComment.to
        )
      );
    }
  }

  // 自动角色高亮装饰
  for (const occ of parsed.occurrences) {
    if (occ.to <= occ.from || occ.to > rawText.length) continue;
    const colorIdx = charColorMap.get(occ.characterId) ?? 0;
    let tokenCls = `nvl-char-token nvl-color-${colorIdx}`;
    if (spotlightCharId) {
      tokenCls +=
        occ.characterId === spotlightCharId ? ' is-spotlight' : ' is-dimmed';
    }
    ranges.push(
      Decoration.mark({
        class: tokenCls,
        attributes: { 'data-char-id': occ.characterId },
      }).range(occ.from, occ.to)
    );
  }

  // AI 批注与剧情讨论标线装饰
  for (const ann of resolvedAnns) {
    if (ann.to <= ann.from || ann.to > rawText.length) continue;
    ranges.push(
      Decoration.mark({
        class: `nvl-ann-mark kind-${ann.kind}`,
        attributes: { 'data-ann-id': ann.id },
      }).range(ann.from, ann.to)
    );
  }

  // ignore getLineAtOffset unused warning safely
  void getLineAtOffset;
  return Decoration.set(ranges, true);
}

export const NvlLiveEditor: React.FC<NvlLiveEditorProps> = ({
  docKey,
  value,
  mode,
  spotlightCharId,
  externalAnnotations,
  jumpRequest,
  onChange,
  onCleanCopy,
  onCmdClickCharacter,
  onClickAnnotation,
  onSelectionQuoteChange,
  onScrollTopChange,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const gutterCompartmentRef = useRef(new Compartment());

  const modeRef = useRef(mode);
  modeRef.current = mode;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onCleanCopyRef = useRef(onCleanCopy);
  onCleanCopyRef.current = onCleanCopy;

  const onCmdClickCharacterRef = useRef(onCmdClickCharacter);
  onCmdClickCharacterRef.current = onCmdClickCharacter;

  const onClickAnnotationRef = useRef(onClickAnnotation);
  onClickAnnotationRef.current = onClickAnnotation;

  const onSelectionQuoteChangeRef = useRef(onSelectionQuoteChange);
  onSelectionQuoteChangeRef.current = onSelectionQuoteChange;

  const spotlightRef = useRef(spotlightCharId);
  spotlightRef.current = spotlightCharId;

  const externalAnnotationsRef = useRef(externalAnnotations);
  externalAnnotationsRef.current = externalAnnotations;

  const arrivalLineRef = useRef<number | null>(null);

  // 初始化或切换文档时挂载 CodeMirror 6
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const nvlDecorationField = StateField.define<{
      deco: DecorationSet;
      spotlightCharId: string | null;
      arrivalLine: number | null;
      externalAnnotations: NvlAnnotationInput[];
    }>({
      create(state) {
        const raw = state.doc.toString();
        return {
          deco: buildNvlDecorations(
            raw,
            state.doc.lines,
            (pos) => state.doc.lineAt(pos),
            (ln) => state.doc.line(ln),
            spotlightRef.current,
            null,
            externalAnnotationsRef.current
          ),
          spotlightCharId: spotlightRef.current,
          arrivalLine: null,
          externalAnnotations: externalAnnotationsRef.current,
        };
      },
      update(prev, tr) {
        let nextSpotlight = prev.spotlightCharId;
        let nextArrival = prev.arrivalLine;
        let nextAnns = prev.externalAnnotations;
        let metaChanged = false;

        for (const eff of tr.effects) {
          if (eff.is(setNvlDecorMeta)) {
            nextSpotlight = eff.value.spotlightCharId;
            nextArrival = eff.value.arrivalLine;
            nextAnns = eff.value.externalAnnotations;
            metaChanged = true;
          }
        }

        if (!tr.docChanged && !metaChanged) {
          return prev;
        }

        const raw = tr.state.doc.toString();
        return {
          deco: buildNvlDecorations(
            raw,
            tr.state.doc.lines,
            (pos) => tr.state.doc.lineAt(pos),
            (ln) => tr.state.doc.line(ln),
            nextSpotlight,
            nextArrival,
            nextAnns
          ),
          spotlightCharId: nextSpotlight,
          arrivalLine: nextArrival,
          externalAnnotations: nextAnns,
        };
      },
      provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
    });

    const domInteractions = EditorView.domEventHandlers({
      mousedown(event, view) {
        const isCmdClick = (event.metaKey || event.ctrlKey) && event.button === 0;
        if (!isCmdClick || !onCmdClickCharacterRef.current) {
          return false;
        }

        const targetEl =
          event.target instanceof HTMLElement
            ? event.target.closest<HTMLElement>('[data-char-id]')
            : null;
        const clickPos = view.posAtCoords({
          x: event.clientX,
          y: event.clientY,
        });
        const parsed = parseNvlDocument(view.state.doc.toString());

        // 优先精确匹配点击坐标落入的角色 occurrence
        let hitOcc =
          clickPos !== null
            ? parsed.occurrences.find(
                (o) => clickPos >= o.from && clickPos <= o.to
              )
            : undefined;

        if (!hitOcc && targetEl) {
          const cid = targetEl.getAttribute('data-char-id') || '';
          if (clickPos !== null) {
            // 找距离点击位置最近的该角色 occurrence
            const candidates = parsed.occurrences.filter(
              (o) => o.characterId === cid
            );
            hitOcc = candidates.sort(
              (a, b) =>
                Math.abs(a.from - clickPos) - Math.abs(b.from - clickPos)
            )[0];
          }
        }

        if (!hitOcc) return false;

        const charEntity = parsed.characters.find(
          (c) => c.id === hitOcc.characterId
        );
        if (!charEntity) return false;

        event.preventDefault();
        event.stopPropagation();

        const rect = targetEl?.getBoundingClientRect();
        const coords = view.coordsAtPos(hitOcc.from);
        const anchor: PeekAnchorRect = rect
          ? { x: rect.left, top: rect.top, bottom: rect.bottom }
          : coords
            ? { x: coords.left, top: coords.top, bottom: coords.bottom }
            : {
                x: event.clientX,
                top: event.clientY - 10,
                bottom: event.clientY + 12,
              };

        onCmdClickCharacterRef.current({
          characterName: charEntity.name,
          fromOffset: hitOcc.from,
          lineNumber: hitOcc.lineNumber,
          anchor,
        });
        return true;
      },
      click(event, view) {
        if (event.metaKey || event.ctrlKey || event.button !== 0) {
          return false;
        }
        if (!onClickAnnotationRef.current) return false;

        const annEl =
          event.target instanceof HTMLElement
            ? event.target.closest<HTMLElement>('[data-ann-id]')
            : null;
        if (!annEl) return false;

        const annId = annEl.getAttribute('data-ann-id');
        if (!annId) return false;

        const parsed = parseNvlDocument(view.state.doc.toString());
        const resolvedList = resolveAnnotationsForDocument(
          parsed,
          externalAnnotationsRef.current
        );
        const hitAnn = resolvedList.find((a) => a.id === annId);
        if (!hitAnn) return false;

        const rect = annEl.getBoundingClientRect();
        onClickAnnotationRef.current(hitAnn, {
          x: rect.left,
          top: rect.top,
          bottom: rect.bottom,
        });
        return false;
      },
      copy(event, view) {
        // 源码态保留完整原始复制（包含 // 暗注与 Frontmatter）
        if (modeRef.current === 'source') {
          return false;
        }

        const sel = view.state.selection.main;
        if (sel.empty) return false;

        const fullText = view.state.doc.toString();
        const res = extractCleanCopyText(fullText, sel.from, sel.to);

        // 若选区仅仅落在一句 // 暗注内部（cleanText 为空），保留原文本方便作者在编辑器内移动备注
        if (res.cleanText.trim().length === 0) {
          return false;
        }

        if (event.clipboardData) {
          event.preventDefault();
          event.clipboardData.setData('text/plain', res.cleanText);
          onCleanCopyRef.current(res);
          return true;
        }
        return false;
      },
    });

    const state = EditorState.create({
      doc: value,
      extensions: [
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        closeBrackets(),
        gutterCompartmentRef.current.of(mode === 'source' ? lineNumbers() : []),
        nvlDecorationField,
        domInteractions,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.selectionSet && onSelectionQuoteChangeRef.current) {
            const sel = update.state.selection.main;
            if (sel.empty || sel.to - sel.from > 120) {
              onSelectionQuoteChangeRef.current('');
            } else {
              const txt = update.state.sliceDoc(sel.from, sel.to).trim();
              onSelectionQuoteChangeRef.current(
                txt.includes('\n') ? '' : txt
              );
            }
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: host,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  // 同步外部文本变更（例如点击“排除角色”或“归并别名”更新了 Frontmatter）
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentText = view.state.doc.toString();
    if (currentText !== value) {
      view.dispatch({
        changes: { from: 0, to: currentText.length, insert: value },
      });
    }
  }, [value]);

  // 切换 写作态 / 源码态 行号槽
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: gutterCompartmentRef.current.reconfigure(
        mode === 'source' ? lineNumbers() : []
      ),
    });
  }, [mode]);

  // 同步角色聚光状态与外部批注变更
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setNvlDecorMeta.of({
        spotlightCharId,
        arrivalLine: arrivalLineRef.current,
        externalAnnotations,
      }),
    });
  }, [spotlightCharId, externalAnnotations]);

  // 响应目录或角色出场位置跳转
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpRequest) return;

    const clampedPos = Math.max(
      0,
      Math.min(jumpRequest.from, view.state.doc.length)
    );
    const targetLine = view.state.doc.lineAt(clampedPos).number;
    arrivalLineRef.current = targetLine;

    view.dispatch({
      selection: { anchor: clampedPos },
      effects: [
        EditorView.scrollIntoView(clampedPos, { y: 'center' }),
        setNvlDecorMeta.of({
          spotlightCharId: spotlightRef.current,
          arrivalLine: targetLine,
          externalAnnotations: externalAnnotationsRef.current,
        }),
      ],
    });
    view.focus();

    const timer = window.setTimeout(() => {
      arrivalLineRef.current = null;
      if (viewRef.current) {
        viewRef.current.dispatch({
          effects: setNvlDecorMeta.of({
            spotlightCharId: spotlightRef.current,
            arrivalLine: null,
            externalAnnotations: externalAnnotationsRef.current,
          }),
        });
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [jumpRequest]);

  return (
    <div
      className="nvl-workspace-scroll"
      onScroll={(e) => onScrollTopChange?.(e.currentTarget.scrollTop)}
    >
      <div
        ref={hostRef}
        className={`nvl-cm-host mode-${mode}`}
        data-testid="nvl-live-editor"
      />
    </div>
  );
};

import React, { useState } from 'react';
import {
  NVL_AI_ANNOTATION_JSON_SCHEMA,
  buildAiNovelReviewPrompt,
  type NvlAnnotationInput,
  type NvlAnnotationKind,
  type ResolvedNvlAnnotation,
} from '../nvl-core/index.ts';
import { getAnnotationKindLabel } from './AnnotationFloatingCard.tsx';

interface AnnotationPanelProps {
  rawText: string;
  annotations: ResolvedNvlAnnotation[];
  annotationsVisible: boolean;
  selectedQuote: string;
  onToggleVisible: () => void;
  onJumpToAnnotation: (ann: ResolvedNvlAnnotation) => void;
  onAcceptAnnotation: (ann: ResolvedNvlAnnotation) => void;
  onDismissAnnotation: (ann: ResolvedNvlAnnotation) => void;
  onPushAnnotations: (inputs: NvlAnnotationInput[], replaceAll?: boolean) => void;
  onResetDemoAnnotations: () => void;
  onNotify: (msg: string) => void;
}

const SAMPLE_INJECT_JSON = JSON.stringify(
  {
    version: 'nvl-annotations/v1',
    annotations: [
      {
        kind: 'plot',
        quote: '水路',
        author: 'AI 剧情推演',
        comment: '注意：前文提到亥时正下暴雨，江面夜行乌篷船在第二章可适当补充风浪阻力细节。',
      },
    ],
  },
  null,
  2
);

export const AnnotationPanel: React.FC<AnnotationPanelProps> = ({
  rawText,
  annotations,
  annotationsVisible,
  selectedQuote,
  onToggleVisible,
  onJumpToAnnotation,
  onAcceptAnnotation,
  onDismissAnnotation,
  onPushAnnotations,
  onResetDemoAnnotations,
  onNotify,
}) => {
  const [tab, setTab] = useState<'list' | 'api'>('list');
  const [filterKind, setFilterKind] = useState<'all' | NvlAnnotationKind>('all');
  const [quickNote, setQuickNote] = useState('');
  const [quickKind, setQuickKind] = useState<NvlAnnotationKind>('plot');
  const [jsonDraft, setJsonDraft] = useState(SAMPLE_INJECT_JSON);

  const filtered =
    filterKind === 'all'
      ? annotations
      : annotations.filter((a) => a.kind === filterKind);

  const cleanSelected = selectedQuote.trim();

  const handleQuickAdd = () => {
    if (!cleanSelected || !quickNote.trim()) return;
    onPushAnnotations([
      {
        id: `manual-${Date.now()}`,
        kind: quickKind,
        quote: cleanSelected,
        comment: quickNote.trim(),
        author: '剧情讨论',
      },
    ]);
    setQuickNote('');
    onNotify('已添加高亮批注');
  };

  const handleInjectJson = () => {
    try {
      const parsed = JSON.parse(jsonDraft);
      const list: NvlAnnotationInput[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.annotations)
          ? parsed.annotations
          : [];
      if (list.length === 0) {
        onNotify('JSON 中未找到有效的 annotations 数组');
        return;
      }
      onPushAnnotations(list);
      setTab('list');
      onNotify(`成功通过接口注入 ${list.length} 条批注`);
    } catch {
      onNotify('JSON 格式解析失败，请检查语法');
    }
  };

  const handleCopyPromptAndSchema = async () => {
    const bundle = [
      buildAiNovelReviewPrompt(rawText),
      '',
      '--- JSON Schema (nvl-annotations/v1) ---',
      JSON.stringify(NVL_AI_ANNOTATION_JSON_SCHEMA.schema, null, 2),
    ].join('\n');
    await navigator.clipboard?.writeText(bundle);
    onNotify('已复制 AI 审校 Prompt 与 JSON Schema');
  };

  return (
    <div className="nvl-ann-popover" onClick={(e) => e.stopPropagation()}>
      <div className="nvl-popover-header">
        <div className="nvl-mode-switch">
          <button
            className={`nvl-mode-btn${tab === 'list' ? ' is-active' : ''}`}
            onClick={() => setTab('list')}
          >
            本章批注 ({annotations.length})
          </button>
          <button
            className={`nvl-mode-btn${tab === 'api' ? ' is-active' : ''}`}
            onClick={() => setTab('api')}
          >
            AI 接口协议
          </button>
        </div>

        <button
          className="nvl-mini-btn"
          onClick={onToggleVisible}
          title="快捷键 ⇧⌘M 切换正文中批注波浪线/高亮的显示或隐藏"
        >
          {annotationsVisible ? '隐藏标线' : '显示标线'}
        </button>
      </div>

      {tab === 'list' ? (
        <div className="nvl-popover-body">
          {/* 分类筛选 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '2px 4px 8px',
            }}
          >
            <div style={{ display: 'flex', gap: 4 }}>
              {(['all', 'typo', 'polish', 'plot'] as const).map((k) => (
                <button
                  key={k}
                  className={`nvl-mini-btn${
                    filterKind === k ? ' is-active' : ''
                  }`}
                  style={
                    filterKind === k
                      ? {
                          background: 'var(--bg-selected-focus)',
                          color: 'var(--text-1)',
                          fontWeight: 500,
                        }
                      : undefined
                  }
                  onClick={() => setFilterKind(k)}
                >
                  {k === 'all' ? '全部' : getAnnotationKindLabel(k)}
                </button>
              ))}
            </div>
            <button
              className="nvl-mini-btn"
              onClick={onResetDemoAnnotations}
              title="恢复内置的 AI 批注演示数据"
            >
              重置示例
            </button>
          </div>

          {/* 选中正文时的快捷讨论批注框 */}
          {cleanSelected && cleanSelected.length <= 80 && (
            <div
              style={{
                background: 'var(--bg-content)',
                border: '1px solid var(--hairline-strong)',
                borderRadius: 7,
                padding: '8px 10px',
                marginBottom: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-2)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                对选中句加批注：「{cleanSelected}」
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="nvl-merge-select"
                  value={quickKind}
                  onChange={(e) =>
                    setQuickKind(e.target.value as NvlAnnotationKind)
                  }
                >
                  <option value="plot">剧情讨论</option>
                  <option value="polish">待润色</option>
                  <option value="typo">勘误标记</option>
                </select>
                <input
                  type="text"
                  placeholder="输入讨论或修改想法…"
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleQuickAdd();
                  }}
                  style={{
                    flex: 1,
                    fontSize: 12,
                    padding: '3px 7px',
                    borderRadius: 4,
                    border: '1px solid var(--hairline-strong)',
                    background: 'var(--bg-raised)',
                    color: 'var(--text-1)',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  className="nvl-ann-accept-btn"
                  onClick={handleQuickAdd}
                >
                  标注
                </button>
              </div>
            </div>
          )}

          {filtered.length === 0 ? (
            <div
              style={{
                padding: '24px 12px',
                textAlign: 'center',
                fontSize: 12,
                color: 'var(--text-3)',
              }}
            >
              当前分类下暂无待处理批注
            </div>
          ) : (
            filtered.map((ann) => (
              <div
                key={ann.id}
                className="nvl-ann-list-item"
                onClick={() => onJumpToAnnotation(ann)}
              >
                <div className="nvl-ann-card-top">
                  <span className={`nvl-ann-badge kind-${ann.kind}`}>
                    {getAnnotationKindLabel(ann.kind)}
                  </span>
                  <span className="nvl-ann-author">
                    {ann.author} · 第 {ann.lineNumber} 行
                  </span>
                </div>

                {ann.suggestion !== undefined ? (
                  <div
                    style={{
                      fontFamily: 'var(--font-novel)',
                      fontSize: 13,
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 5,
                    }}
                  >
                    <span className="nvl-ann-del">{ann.quote}</span>
                    <span className="nvl-ann-arrow">→</span>
                    <span className="nvl-ann-ins">{ann.suggestion}</span>
                  </div>
                ) : (
                  <div
                    style={{
                      fontFamily: 'var(--font-novel)',
                      fontSize: 13,
                      color: 'var(--text-1)',
                    }}
                  >
                    「{ann.quote}」
                  </div>
                )}

                <div className="nvl-ann-comment">{ann.comment}</div>

                <div
                  className="nvl-ann-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="nvl-mini-btn"
                    onClick={() => onDismissAnnotation(ann)}
                  >
                    忽略
                  </button>
                  {ann.suggestion !== undefined && (
                    <button
                      type="button"
                      className="nvl-ann-accept-btn"
                      onClick={() => onAcceptAnnotation(ann)}
                    >
                      采纳替换
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div
          className="nvl-popover-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text-2)' }}>
            已预留<strong>双轨 AI 批注接口</strong>（均以原文片段{' '}
            <code>quote</code> 自动锚定，大模型无需计算字符偏移，且全选复制净稿时
            100% 自动隔离）：
          </div>

          <div>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                marginBottom: 4,
                color: 'var(--text-1)',
              }}
            >
              1. 宿主 / Agent / MCP 桥接 API (window.nvlAPI)
            </div>
            <div className="nvl-api-code-hint">{`// WebView / MCP 外部直接推送批注：
window.nvlAPI.pushAnnotations([
  { kind: "typo", quote: "拔弄", suggestion: "拨弄", comment: "形近字" },
  { kind: "plot", quote: "开元通宝", comment: "第12章回收此伏笔" }
]);`}</div>
          </div>

          <div>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                marginBottom: 4,
                color: 'var(--text-1)',
              }}
            >
              2. 文件内联朱批语法（适合直接改文件的 AI Agent）
            </div>
            <div className="nvl-api-code-hint">{`// @typo("拔弄" -> "拨弄"): 形近字勘误
// @polish("原句" -> "润色句"): 节奏更紧凑
// @plot("缺了一角的开元通宝"): 伏笔一致性高亮`}</div>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--text-1)',
                }}
              >
                3. 在线 JSON 协议注入沙盒 (nvl-annotations/v1)
              </span>
              <button
                type="button"
                className="nvl-mini-btn"
                onClick={() => void handleCopyPromptAndSchema()}
              >
                复制 LLM Prompt
              </button>
            </div>
            <textarea
              className="nvl-api-textarea"
              value={jsonDraft}
              onChange={(e) => setJsonDraft(e.target.value)}
              spellCheck={false}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                marginTop: 6,
              }}
            >
              <button
                type="button"
                className="nvl-ann-accept-btn"
                onClick={handleInjectJson}
              >
                推送批注到当前章
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

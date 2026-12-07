import { parseNvlBlocks } from './parser.ts';
import type { NvlBlock, NvlDocument } from './types.ts';

/**
 * 三类核心创作/AI 辅助批注：
 * - `typo`: 错别字、漏字、标点或语病勘误（朱砂波浪线，通常附带 suggestion 一键修正）
 * - `polish`: 语句润色、节奏推敲、用词升级（琥珀虚线，可附带改写 suggestion）
 * - `plot`: 剧情讨论、前后吃书预警、伏笔呼应高亮（宣纸暖金荧光墨迹 + 页边朱批点）
 */
export type NvlAnnotationKind = 'typo' | 'polish' | 'plot';

export type NvlAnnotationStatus = 'open' | 'accepted' | 'dismissed';

/**
 * 面向 AI Agent / MCP / LLM Structured Output 的标准输入协议。
 * 采用 `quote`（原文片段锚点）+ 可选 `lineHint` 定位，无需让大模型手算容易出错的字符偏移。
 */
export interface NvlAnnotationInput {
  id?: string;
  /** 目标章节文件 ID 或文件名（单文件调用时可省略） */
  targetFile?: string;
  kind: NvlAnnotationKind;
  /** 需要高亮批注的原文精确片段（无需包含段首缩进空格） */
  quote: string;
  /** 可选行号提示：当同一短语在章内多次出现时，自动吸附到距离 lineHint 最近的一处 */
  lineHint?: number;
  /** 可选第几次出现（0-based），优先级次于 lineHint */
  occurrenceIndex?: number;
  /** 批注正文：勘误原因、润色思路或剧情讨论内容 */
  comment: string;
  /** 可选替换文本（用于 typo 修正或 polish 改写，支持一键采纳替换原文） */
  suggestion?: string;
  /** 批注署名（如 "AI 审校"、"剧情顾问"、"作者自注"） */
  author?: string;
  status?: NvlAnnotationStatus;
}

export interface NvlAnnotationBatchPayload {
  version: 'nvl-annotations/v1';
  targetFile?: string;
  annotations: NvlAnnotationInput[];
}

export interface ResolvedNvlAnnotation {
  id: string;
  kind: NvlAnnotationKind;
  quote: string;
  comment: string;
  suggestion?: string;
  author: string;
  status: NvlAnnotationStatus;
  /** 来源：external 为外部 AI 接口注入；directive 为写在 .nvl 内的 `// @typo(...)` 原生指令 */
  origin: 'external' | 'directive';
  /** 在完整原文中的精确起始偏移 */
  from: number;
  /** 在完整原文中的精确结束偏移 */
  to: number;
  blockId: string;
  lineNumber: number;
  /** 若来自文件内 `// @...` 指令行，记录该指令行起止范围以便采纳后一并清理 */
  directiveLineRange?: {
    from: number;
    to: number;
    lineNumber: number;
  };
}

/**
 * 供任意大模型（Gemini / Claude / OpenAI）Structured Output 直接复用的 JSON Schema
 */
export const NVL_AI_ANNOTATION_JSON_SCHEMA = {
  name: 'nvl_manuscript_annotations',
  description: '针对 .nvl 小说章节输出错别字勘误、文笔润色建议与剧情一致性讨论批注',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      version: { type: 'string', enum: ['nvl-annotations/v1'] },
      annotations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['typo', 'polish', 'plot'],
              description: 'typo=错别字/语病勘误, polish=语句润色优化, plot=剧情/设定讨论高亮',
            },
            quote: {
              type: 'string',
              description: '原文中需要标注的连续原句或词组片段（必须与原文逐字一致）',
            },
            lineHint: {
              type: 'integer',
              description: '可选的大致行号提示',
            },
            suggestion: {
              type: 'string',
              description: '可选的替换建议文本（typo 和 polish 建议填写，plot 可省略）',
            },
            comment: {
              type: 'string',
              description: '简明扼要的批注说明、修改理由或剧情讨论意见',
            },
            author: {
              type: 'string',
              description: '批注角色名称，如 AI 审校 / 剧情顾问',
            },
          },
          required: ['kind', 'quote', 'comment'],
          additionalProperties: false,
        },
      },
    },
    required: ['version', 'annotations'],
    additionalProperties: false,
  },
} as const;

/**
 * 生成发往 LLM 的标准小说审校 Prompt 模板（后续接入 AI 接口可直接调用）
 */
export function buildAiNovelReviewPrompt(rawNvlText: string): string {
  return [
    '你是一位资深中文小说责编与校对顾问。请审阅以下 .nvl 小说手稿（忽略以 // 开头的作者暗注），返回 JSON 格式的批注列表（遵循 nvl-annotations/v1 协议）：',
    '1. kind="typo"：挑出真正的错别字、漏字或明显病句，提供准确的 quote 与替换 suggestion。',
    '2. kind="polish"：挑出节奏拖沓、意象违和或可更有画面感的语句，提供改写 suggestion 与简短理由。',
    '3. kind="plot"：围绕伏笔呼应、人物动机、设定前后一致性做高亮讨论（无需 suggestion）。',
    '',
    '--- 手稿正文开始 ---',
    rawNvlText,
    '--- 手稿正文结束 ---',
  ].join('\n');
}

/**
 * 支持在 .nvl 纯文本内用 `// @typo("原词" -> "新词"): 说明` 或 `// @plot("原句"): 讨论` 书写原生批注指令
 * （因为以 `//` 开头，全选复制进作家助手时同样会自动跳过，不污染净稿！）
 */
const INLINE_DIRECTIVE_RE =
  /^@(typo|polish|plot|勘误|润色|剧情)\s*\(\s*["“「](.+?)["”」](?:\s*(?:->|→|=>)\s*["“「](.*?)["”」])?\s*\)\s*[：:]\s*(.+)$/i;

function normalizeDirectiveKind(rawKind: string): NvlAnnotationKind {
  const k = rawKind.toLowerCase();
  if (k === 'typo' || k === '勘误') return 'typo';
  if (k === 'polish' || k === '润色') return 'polish';
  return 'plot';
}

export function parseDirectiveFromCommentBlock(
  block: NvlBlock
): {
  kind: NvlAnnotationKind;
  quote: string;
  suggestion?: string;
  comment: string;
} | null {
  if (block.kind !== 'comment_line') return null;
  const trimmed = block.bodyText.trim();
  const m = trimmed.match(INLINE_DIRECTIVE_RE);
  if (!m) return null;

  return {
    kind: normalizeDirectiveKind(m[1]),
    quote: m[2],
    suggestion: m[3] !== undefined ? m[3] : undefined,
    comment: m[4].trim(),
  };
}

function locateQuoteInBlocks(
  narrativeBlocks: NvlBlock[],
  quote: string,
  lineHint?: number,
  occurrenceIndex?: number
): {
  from: number;
  to: number;
  blockId: string;
  lineNumber: number;
} | null {
  const cleanQuote = quote.trim();
  if (!cleanQuote) return null;

  const candidates: Array<{
    from: number;
    to: number;
    blockId: string;
    lineNumber: number;
  }> = [];

  for (const block of narrativeBlocks) {
    const text = block.bodyText;
    if (!text) continue;
    let searchPos = 0;
    while ((searchPos = text.indexOf(cleanQuote, searchPos)) !== -1) {
      candidates.push({
        from: block.bodyFrom + searchPos,
        to: block.bodyFrom + searchPos + cleanQuote.length,
        blockId: block.id,
        lineNumber: block.lineNumber,
      });
      searchPos += Math.max(1, cleanQuote.length);
    }
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  if (typeof lineHint === 'number' && Number.isFinite(lineHint)) {
    let best = candidates[0];
    let bestDist = Math.abs(best.lineNumber - lineHint);
    for (let i = 1; i < candidates.length; i++) {
      const dist = Math.abs(candidates[i].lineNumber - lineHint);
      if (dist < bestDist) {
        best = candidates[i];
        bestDist = dist;
      }
    }
    return best;
  }

  if (
    typeof occurrenceIndex === 'number' &&
    occurrenceIndex >= 0 &&
    occurrenceIndex < candidates.length
  ) {
    return candidates[occurrenceIndex];
  }

  return candidates[0];
}

/**
 * 将外部 AI 注入的 `NvlAnnotationInput[]` 与文件内可选的 `// @typo|polish|plot` 指令
 * 统一锚定到当前 `NvlDocument` 的精确正文坐标上。
 */
export function resolveAnnotationsForDocument(
  doc: NvlDocument,
  externalInputs: NvlAnnotationInput[] = []
): ResolvedNvlAnnotation[] {
  const narrativeBlocks = doc.blocks.filter(
    (b) =>
      (b.kind === 'paragraph' ||
        b.kind === 'chapter' ||
        b.kind === 'volume' ||
        b.kind === 'section') &&
      b.bodyText.length > 0
  );

  const resolved: ResolvedNvlAnnotation[] = [];

  // 1. 解析文件内自带的 `// @typo(...)` / `// @polish(...)` / `// @plot(...)` 指令
  for (const block of doc.blocks) {
    const dir = parseDirectiveFromCommentBlock(block);
    if (!dir) continue;
    const hit = locateQuoteInBlocks(
      narrativeBlocks,
      dir.quote,
      block.lineNumber - 1
    );
    if (!hit) continue;

    resolved.push({
      id: `dir-${block.lineNumber}-${hit.from}`,
      kind: dir.kind,
      quote: dir.quote,
      comment: dir.comment,
      suggestion: dir.suggestion,
      author: '内联朱批',
      status: 'open',
      origin: 'directive',
      from: hit.from,
      to: hit.to,
      blockId: hit.blockId,
      lineNumber: hit.lineNumber,
      directiveLineRange: {
        from: block.from,
        to: block.to,
        lineNumber: block.lineNumber,
      },
    });
  }

  // 2. 解析外部 API / AI 接口推送的批注列表
  externalInputs.forEach((inp, idx) => {
    const status = inp.status ?? 'open';
    if (status !== 'open') return;

    const hit = locateQuoteInBlocks(
      narrativeBlocks,
      inp.quote,
      inp.lineHint,
      inp.occurrenceIndex
    );
    if (!hit) return;

    resolved.push({
      id: inp.id || `ext-${idx}-${hit.from}`,
      kind: inp.kind,
      quote: inp.quote.trim(),
      comment: inp.comment,
      suggestion: inp.suggestion,
      author: inp.author || (inp.kind === 'plot' ? 'AI 剧情顾问' : 'AI 审校'),
      status: 'open',
      origin: 'external',
      from: hit.from,
      to: hit.to,
      blockId: hit.blockId,
      lineNumber: hit.lineNumber,
    });
  });

  resolved.sort((a, b) => a.from - b.from);
  return resolved;
}

/**
 * 一键采纳批注的替换建议（`suggestion`），原子更新 `.nvl` 原文：
 * - 将原文 `[ann.from, ann.to]` 替换为 `ann.suggestion`
 * - 若该批注源自文件内的 `// @typo|polish` 指令行，顺带自动移除该指令行
 */
export function applyAnnotationSuggestionToText(
  rawText: string,
  ann: ResolvedNvlAnnotation
): string {
  if (ann.suggestion === undefined) return rawText;
  // 校验目标区间依旧匹配 quote，防止并发偏移误伤
  if (rawText.slice(ann.from, ann.to) !== ann.quote) {
    const { blocks } = parseNvlBlocks(rawText);
    const narrativeBlocks = blocks.filter(
      (b) =>
        b.kind === 'paragraph' ||
        b.kind === 'chapter' ||
        b.kind === 'volume' ||
        b.kind === 'section'
    );
    const relocated = locateQuoteInBlocks(
      narrativeBlocks,
      ann.quote,
      ann.lineNumber
    );
    if (!relocated) return rawText;
    return (
      rawText.slice(0, relocated.from) +
      ann.suggestion +
      rawText.slice(relocated.to)
    );
  }

  const edits: Array<{ from: number; to: number; insert: string }> = [
    { from: ann.from, to: ann.to, insert: ann.suggestion },
  ];

  if (ann.origin === 'directive' && ann.directiveLineRange) {
    let delFrom = ann.directiveLineRange.from;
    let delTo = ann.directiveLineRange.to;
    // 连同该指令行占用的换行符一并干净移除
    if (rawText[delTo] === '\n') {
      delTo += 1;
    } else if (rawText[delTo] === '\r' && rawText[delTo + 1] === '\n') {
      delTo += 2;
    } else if (delFrom > 0 && rawText[delFrom - 1] === '\n') {
      delFrom -= 1;
      if (delFrom > 0 && rawText[delFrom - 1] === '\r') delFrom -= 1;
    }
    edits.push({ from: delFrom, to: delTo, insert: '' });
  }

  // 从后往前应用编辑，确保前序偏移不漂移
  edits.sort((a, b) => b.from - a.from);
  let out = rawText;
  for (const ed of edits) {
    out = out.slice(0, ed.from) + ed.insert + out.slice(ed.to);
  }
  return out;
}

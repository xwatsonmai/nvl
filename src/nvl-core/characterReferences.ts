import {
  isLatinTerm,
  isValidTermBoundary,
} from './englishCharacterDetector.ts';
import { parseNvlDocument } from './index.ts';
import type { NvlBlock, NvlDocument } from './types.ts';

export interface NvlChapterInput {
  fileId: string;
  fileName: string;
  content: string;
  parsed?: NvlDocument;
}

export interface NvlCharacterContextItem {
  id: string;
  fileId: string;
  fileName: string;
  chapterTitle: string;
  lineNumber: number;
  /** 在该文件原文中的精确起始偏移 */
  from: number;
  to: number;
  /** 实际命中的文本（主名或别名，如“沈公子”、“枯木客”） */
  matchedText: string;
  /** 单行紧凑摘要（用于折叠行，约 36 字） */
  compactPrefix: string;
  compactMatch: string;
  compactSuffix: string;
  /** 展开态：前一段末句引子（同场景内） */
  beforeContext: string;
  /** 展开态：当前命中句/段窗口 */
  currentPrefix: string;
  currentMatch: string;
  currentSuffix: string;
  /** 展开态：下一段首句呼应（同场景内） */
  afterContext: string;
}

export interface NvlChapterReferenceGroup {
  fileId: string;
  fileName: string;
  chapterLabel: string;
  isFirstAppearanceChapter: boolean;
  items: NvlCharacterContextItem[];
}

export interface NvlCharacterReferenceReport {
  characterName: string;
  allAliases: string[];
  colorIndex: number;
  totalOccurrences: number;
  chapterCount: number;
  groups: NvlChapterReferenceGroup[];
}

function getContextLengthMultiplier(text: string): number {
  return /^[\x00-\x7F\s—–‘’“”…]+$/.test(text) ? 2.15 : 1;
}

/** 截取上一段的最后一句（自动适配中英文字符宽度，交代前因而不撑爆高度） */
function extractTailSentence(text: string, baseMaxChars = 62): string {
  const clean = text.replace(/^[\s\u3000]+/, '').trim();
  if (!clean) return '';
  const maxChars = Math.round(baseMaxChars * getContextLengthMultiplier(clean));
  if (clean.length <= maxChars) return clean;

  // 在末尾 maxChars 范围内寻找句末标点切分点
  const tailSlice = clean.slice(-maxChars);
  const punctMatch = tailSlice.match(/[。！？；…”」』.!?"]\s*(.+)$/);
  if (punctMatch && punctMatch[1].trim().length >= 12) {
    return punctMatch[1].trim();
  }
  return `…${tailSlice}`;
}

/** 截取下一段的第一句（自动适配中英文字符宽度，交代对话回应或动作结果） */
function extractHeadSentence(text: string, baseMaxChars = 64): string {
  const clean = text.replace(/^[\s\u3000]+/, '').trim();
  if (!clean) return '';
  const maxChars = Math.round(baseMaxChars * getContextLengthMultiplier(clean));

  // 若第一句带完整引号或句号且长度适中，优先按自然句末截断（兼容中英文句号/问号/叹号）
  for (let i = 10; i < Math.min(clean.length, maxChars); i++) {
    const ch = clean[i];
    if (
      ch === '。' ||
      ch === '！' ||
      ch === '？' ||
      ch === '!' ||
      ch === '?' ||
      (ch === '.' &&
        !/^(?:Mr|Mrs|Ms|Dr|Prof|Capt|Sgt|Col|Gen|Lt|St)\.$/.test(
          clean.slice(Math.max(0, i - 4), i + 1)
        ))
    ) {
      const nextCh = clean[i + 1] ?? '';
      if (
        nextCh === '”' ||
        nextCh === '」' ||
        nextCh === '』' ||
        nextCh === '"'
      ) {
        return clean.slice(0, i + 2);
      }
      return clean.slice(0, i + 1);
    }
  }

  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars)}…`;
}

/** 为超长段落裁剪围绕角色命中位置的自然句窗口 */
function extractCurrentWindow(
  bodyText: string,
  relFrom: number,
  relTo: number,
  baseBeforeLimit = 48,
  baseAfterLimit = 58
): { prefix: string; match: string; suffix: string } {
  const mult = getContextLengthMultiplier(bodyText);
  const beforeLimit = Math.round(baseBeforeLimit * mult);
  const afterLimit = Math.round(baseAfterLimit * mult);
  // 去除段首全角空格但保持相对坐标准确
  const leadingSpaces = bodyText.match(/^[\s\u3000]+/)?.[0].length ?? 0;
  const trimmed = bodyText.slice(leadingSpaces);
  const adjFrom = Math.max(0, relFrom - leadingSpaces);
  const adjTo = Math.max(adjFrom, Math.min(trimmed.length, relTo - leadingSpaces));
  const match = trimmed.slice(adjFrom, adjTo);

  if (trimmed.length <= beforeLimit + afterLimit + match.length + 12) {
    return {
      prefix: trimmed.slice(0, adjFrom),
      match,
      suffix: trimmed.slice(adjTo),
    };
  }

  let winStart = Math.max(0, adjFrom - beforeLimit);
  if (winStart > 0) {
    // 尽量对齐到最近的句读标点之后
    for (let i = winStart; i < Math.min(adjFrom - 8, winStart + 18); i++) {
      if (/[。！？；，]/.test(trimmed[i])) {
        winStart = i + 1;
        break;
      }
    }
  }

  let winEnd = Math.min(trimmed.length, adjTo + afterLimit);
  if (winEnd < trimmed.length) {
    for (let i = winEnd; i > Math.max(adjTo + 8, winEnd - 18); i--) {
      if (/[。！？；，]/.test(trimmed[i - 1])) {
        winEnd = i;
        break;
      }
    }
  }

  const prefix = (winStart > 0 ? '…' : '') + trimmed.slice(winStart, adjFrom);
  const suffix =
    trimmed.slice(adjTo, winEnd) + (winEnd < trimmed.length ? '…' : '');

  return { prefix, match, suffix };
}

/** 单行紧凑摘要（用于未展开状态，一行高 30px） */
function extractCompactWindow(
  bodyText: string,
  relFrom: number,
  relTo: number
): { prefix: string; match: string; suffix: string } {
  return extractCurrentWindow(bodyText, relFrom, relTo, 15, 20);
}

function findPrevNarrativeParagraph(blocks: NvlBlock[], currentIndex: number): string {
  for (let i = currentIndex - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.kind === 'empty' || b.kind === 'comment_line' || b.kind === 'frontmatter') {
      continue;
    }
    // 遇到场景分割或章节标题则不再向前跨场景取上文
    if (
      b.kind === 'scene_break' ||
      b.kind === 'chapter' ||
      b.kind === 'volume' ||
      b.kind === 'section'
    ) {
      return '';
    }
    if (b.kind === 'paragraph' && b.bodyText.trim()) {
      return extractTailSentence(b.bodyText);
    }
  }
  return '';
}

function findNextNarrativeParagraph(blocks: NvlBlock[], currentIndex: number): string {
  for (let i = currentIndex + 1; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === 'empty' || b.kind === 'comment_line' || b.kind === 'frontmatter') {
      continue;
    }
    if (
      b.kind === 'scene_break' ||
      b.kind === 'chapter' ||
      b.kind === 'volume' ||
      b.kind === 'section'
    ) {
      return '';
    }
    if (b.kind === 'paragraph' && b.bodyText.trim()) {
      return extractHeadSentence(b.bodyText);
    }
  }
  return '';
}

function deriveChapterDisplayLabel(doc: NvlDocument, fileName: string): string {
  const chapterHeading = doc.outline.find((o) => o.kind === 'chapter');
  if (chapterHeading) return chapterHeading.title;
  const anyHeading = doc.outline[0];
  if (anyHeading) return anyHeading.title;
  return fileName.replace(/\.nvl$/i, '');
}

/**
 * 跨章节聚合指定角色（含跨章别名归并）的全部出场位置与三明治前后文
 */
export function buildCrossChapterCharacterReferences(
  chapters: NvlChapterInput[],
  clickedCharacterNameOrAlias: string
): NvlCharacterReferenceReport {
  const parsedDocs = chapters.map((ch) => ({
    ...ch,
    doc: ch.parsed ?? parseNvlDocument(ch.content),
  }));

  // 1. 确定主角色名并跨章收集该角色的所有已知别名
  let canonicalName = clickedCharacterNameOrAlias;
  let colorIndex = 0;
  const aliasSet = new Set<string>();

  for (const { doc } of parsedDocs) {
    const found = doc.characters.find(
      (c) =>
        c.name === clickedCharacterNameOrAlias ||
        c.aliases.includes(clickedCharacterNameOrAlias)
    );
    if (found) {
      canonicalName = found.name;
      colorIndex = found.colorIndex;
      break;
    }
  }

  for (const { doc } of parsedDocs) {
    const found = doc.characters.find(
      (c) =>
        c.name === canonicalName ||
        c.aliases.includes(canonicalName) ||
        c.name === clickedCharacterNameOrAlias ||
        c.aliases.includes(clickedCharacterNameOrAlias)
    );
    if (found) {
      if (found.name !== canonicalName) aliasSet.add(found.name);
      for (const a of found.aliases) {
        if (a !== canonicalName) aliasSet.add(a);
      }
    }
  }

  const searchTerms = Array.from(new Set([canonicalName, ...aliasSet])).sort(
    (a, b) => b.length - a.length
  );

  // 2. 逐章扫描出场位置并生成精炼前后文
  const groups: NvlChapterReferenceGroup[] = [];
  let totalOccurrences = 0;

  for (const { fileId, fileName, doc } of parsedDocs) {
    const ignoreSet = new Set(doc.frontmatter.ignore);
    const activeTerms = searchTerms.filter((t) => !ignoreSet.has(t));
    if (activeTerms.length === 0) continue;

    let currentHeading = deriveChapterDisplayLabel(doc, fileName);
    const chapterItems: NvlCharacterContextItem[] = [];

    doc.blocks.forEach((block, blockIdx) => {
      if (block.kind === 'chapter' || block.kind === 'section') {
        currentHeading = block.bodyText || currentHeading;
      }

      if (
        block.kind !== 'paragraph' &&
        block.kind !== 'chapter' &&
        block.kind !== 'volume' &&
        block.kind !== 'section'
      ) {
        return;
      }

      const text = block.bodyText;
      if (!text) return;

      const occupied = new Uint8Array(text.length);
      const matchesInBlock: Array<{ relFrom: number; relTo: number; term: string }> = [];

      for (const term of activeTerms) {
        const latin = isLatinTerm(term);
        let pos = 0;
        while ((pos = text.indexOf(term, pos)) !== -1) {
          const end = pos + term.length;
          if (!isValidTermBoundary(text, pos, end, latin)) {
            pos += 1;
            continue;
          }
          let overlap = false;
          for (let k = pos; k < end; k++) {
            if (occupied[k]) {
              overlap = true;
              break;
            }
          }
          if (!overlap) {
            for (let k = pos; k < end; k++) occupied[k] = 1;
            matchesInBlock.push({ relFrom: pos, relTo: end, term });
          }
          pos += 1;
        }
      }

      if (matchesInBlock.length === 0) return;
      matchesInBlock.sort((a, b) => a.relFrom - b.relFrom);

      const beforeContext = findPrevNarrativeParagraph(doc.blocks, blockIdx);
      const afterContext = findNextNarrativeParagraph(doc.blocks, blockIdx);

      for (const m of matchesInBlock) {
        const compact = extractCompactWindow(text, m.relFrom, m.relTo);
        const expanded = extractCurrentWindow(text, m.relFrom, m.relTo);
        const absFrom = block.bodyFrom + m.relFrom;
        const absTo = block.bodyFrom + m.relTo;

        chapterItems.push({
          id: `${fileId}:${block.lineNumber}:${absFrom}`,
          fileId,
          fileName,
          chapterTitle: currentHeading,
          lineNumber: block.lineNumber,
          from: absFrom,
          to: absTo,
          matchedText: m.term,
          compactPrefix: compact.prefix,
          compactMatch: compact.match,
          compactSuffix: compact.suffix,
          beforeContext,
          currentPrefix: expanded.prefix,
          currentMatch: expanded.match,
          currentSuffix: expanded.suffix,
          afterContext,
        });
      }
    });

    if (chapterItems.length > 0) {
      groups.push({
        fileId,
        fileName,
        chapterLabel: deriveChapterDisplayLabel(doc, fileName),
        isFirstAppearanceChapter: groups.length === 0,
        items: chapterItems,
      });
      totalOccurrences += chapterItems.length;
    }
  }

  return {
    characterName: canonicalName,
    allAliases: Array.from(aliasSet),
    colorIndex,
    totalOccurrences,
    chapterCount: groups.length,
    groups,
  };
}

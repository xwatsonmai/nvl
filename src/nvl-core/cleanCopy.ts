import { parseNvlBlocks } from './parser.ts';
import type { NvlCleanCopyResult } from './types.ts';

/**
 * 面向「作家助手」、番茄/晋江等官方发布平台的净稿提取器：
 * - 自动跳过顶部 `--- ... ---` Frontmatter
 * - 自动跳过整行 `// ...` 作者暗注（且不留多余死空行）
 * - 自动剥离正文行尾的 ` // ...` 行内暗注
 * - 将可选的 `# 第一章 ...` 还原为干净的 `第一章 ...`
 *
 * 支持对全文（⌘A + ⌘C）或任意局部选区 [selFrom, selTo] 进行精确净稿裁剪。
 */
export function extractCleanCopyText(
  fullRawText: string,
  selFrom = 0,
  selTo = fullRawText.length
): NvlCleanCopyResult {
  const start = Math.max(0, Math.min(selFrom, selTo));
  const end = Math.min(fullRawText.length, Math.max(selFrom, selTo));

  if (start === end) {
    return {
      cleanText: '',
      skippedCommentCount: 0,
      skippedFrontmatter: false,
    };
  }

  const { frontmatter, blocks } = parseNvlBlocks(fullRawText);

  let skippedCommentCount = 0;
  let skippedFrontmatter = false;
  const outputLines: string[] = [];
  let prevWasSkippedMetaOrComment = false;

  for (const block of blocks) {
    // 选区完全不与当前块相交
    if (block.to < start || block.from > end) {
      // 特判空行刚好落在边界内
      if (!(block.from === block.to && block.from >= start && block.to <= end)) {
        continue;
      }
    }

    if (block.kind === 'frontmatter') {
      skippedFrontmatter = true;
      prevWasSkippedMetaOrComment = true;
      continue;
    }

    if (block.kind === 'comment_line') {
      skippedCommentCount++;
      prevWasSkippedMetaOrComment = true;
      continue;
    }

    if (block.kind === 'empty') {
      // 如果前一块刚跳过了 frontmatter 或整行暗注，避免留下多余前导或连续空行
      if (outputLines.length === 0) {
        continue;
      }
      if (prevWasSkippedMetaOrComment && outputLines[outputLines.length - 1] === '') {
        continue;
      }
      outputLines.push('');
      prevWasSkippedMetaOrComment = false;
      continue;
    }

    prevWasSkippedMetaOrComment = false;

    // 计算当前块与选区 [start, end] 的交集
    if (block.inlineComment && end > block.inlineComment.from && start < block.inlineComment.to) {
      skippedCommentCount++;
    }

    // 标题或正文的有效内容区间为 [block.bodyFrom, block.bodyTo]
    // 若用户全选或跨行选中，自动去掉 `# ` 前缀；若仅在单行正文内选了几个字，则精确截取那几个字
    const isMultiBlockSelection = start < block.from || end > block.to;

    if (block.kind === 'scene_break') {
      outputLines.push('***');
      continue;
    }

    const effectiveFrom = isMultiBlockSelection
      ? Math.max(start, block.bodyFrom)
      : Math.max(start, block.bodyFrom);
    const effectiveTo = Math.min(end, block.bodyTo);

    if (effectiveTo > effectiveFrom) {
      const slice = fullRawText.slice(effectiveFrom, effectiveTo);
      outputLines.push(slice);
    }
  }

  // 去除尾部可能因末尾暗注产生的悬挂空行，并将连续 3 个以上空行收敛为最多 1 个空行
  const normalizedLines: string[] = [];
  for (const line of outputLines) {
    if (line === '' && normalizedLines[normalizedLines.length - 1] === '') {
      continue;
    }
    normalizedLines.push(line);
  }
  while (normalizedLines.length > 0 && normalizedLines[normalizedLines.length - 1] === '') {
    normalizedLines.pop();
  }

  return {
    cleanText: normalizedLines.join('\n'),
    skippedCommentCount,
    skippedFrontmatter: skippedFrontmatter && Boolean(frontmatter.rawRange),
  };
}

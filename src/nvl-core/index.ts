import { detectCharactersAndOccurrences } from './characterDetector.ts';
import { parseNvlBlocks } from './parser.ts';
import type { NvlDocument } from './types.ts';

export * from './types.ts';
export * from './palette.ts';
export * from './parser.ts';
export * from './cleanCopy.ts';
export * from './englishCharacterDetector.ts';
export * from './characterDetector.ts';
export * from './characterReferences.ts';
export * from './annotations.ts';

/**
 * 一站式解析 `.nvl` 文本：输出结构树、目录大纲、有效净稿字数与自动检测角色高亮数据
 */
export function parseNvlDocument(rawText: string): NvlDocument {
  const { frontmatter, blocks, outline, stats } = parseNvlBlocks(rawText);
  const { characters, occurrences } = detectCharactersAndOccurrences(
    blocks,
    frontmatter
  );

  return {
    rawText,
    frontmatter,
    blocks,
    characters,
    occurrences,
    outline,
    stats,
  };
}

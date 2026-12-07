export type NvlViewMode = 'write' | 'read' | 'source';

export type NvlBlockKind =
  | 'frontmatter'
  | 'volume'
  | 'chapter'
  | 'section'
  | 'scene_break'
  | 'comment_line'
  | 'paragraph'
  | 'empty';

export interface NvlFrontmatter {
  title?: string;
  author?: string;
  /** 主角色名 -> 别名列表 */
  characters: Record<string, string[]>;
  /** 明确排除的非角色词条 */
  ignore: string[];
  rawRange?: {
    from: number;
    to: number;
    startLine: number;
    endLine: number;
  };
}

export interface NvlInlineComment {
  /** 包含前导空白（若有）的起始偏移，便于净稿复制直接裁切 */
  from: number;
  /** `//` 符号本身的起始偏移，便于编辑器精确着色 */
  markerFrom: number;
  to: number;
  text: string;
}

export interface NvlBlock {
  id: string;
  kind: NvlBlockKind;
  lineNumber: number;
  endLineNumber: number;
  from: number;
  to: number;
  rawText: string;
  /** 去除可选 `# ` 前缀、段首缩进空格及行尾暗注后的净文本 */
  bodyText: string;
  /** `bodyText` 在完整原文中的精确起始偏移 */
  bodyFrom: number;
  /** `bodyText` 在完整原文中的精确结束偏移 */
  bodyTo: number;
  /** 原文段首已有的全角/半角空白字符数 */
  leadingSpaceLen: number;
  /** 行尾作者暗注（如 `正文。 // 伏笔`） */
  inlineComment?: NvlInlineComment;
}

export interface NvlMineralColor {
  id: string;
  label: string;
  lightText: string;
  lightBg: string;
  lightUnderline: string;
  darkText: string;
  darkBg: string;
  darkUnderline: string;
}

export interface NvlCharacterOccurrence {
  characterId: string;
  matchedText: string;
  /** 在完整原文中的精确起始偏移 */
  from: number;
  /** 在完整原文中的精确结束偏移 */
  to: number;
  blockId: string;
  lineNumber: number;
}

export interface NvlCharacter {
  id: string;
  /** 主显示名称 */
  name: string;
  /** 包含的所有别名（不含主名） */
  aliases: string[];
  /** 全文正文命中总次数 */
  count: number;
  /** 置信得分 */
  score: number;
  /** 来源：frontmatter 显式配置 或 auto 自动检测 */
  source: 'configured' | 'auto';
  /** 稳定分配的轻阅矿物色位索引 */
  colorIndex: number;
  color: NvlMineralColor;
  /** 按原文顺序排列的所有出场坐标 */
  occurrences: NvlCharacterOccurrence[];
}

export interface NvlOutlineItem {
  id: string;
  kind: 'volume' | 'chapter' | 'section';
  title: string;
  lineNumber: number;
  from: number;
}

export interface NvlStats {
  /** 净稿有效字/词数（不含标点、空白、卷章标题、Frontmatter 与 // 暗注；每个中日韩文字计 1，连续英文/数字词计 1，对齐起点/番茄作家助手及英文 Word Count 标准） */
  cleanCharCount: number;
  /** 净稿含标点字符数（不含空白、卷章标题、Frontmatter 与 // 暗注，便于对照晋江等含标点平台） */
  cleanCharWithPunctCount: number;
  /** 是否以英文/拉丁单词为主（便于 UI 自适应展示“XXX 词 / words”或“XXX 字”） */
  isEnglishDominant: boolean;
  /** 原文总字符数 */
  rawCharCount: number;
  /** 段落数 */
  paragraphCount: number;
  /** 作者暗注条数 */
  commentCount: number;
}

export interface NvlDocument {
  rawText: string;
  frontmatter: NvlFrontmatter;
  blocks: NvlBlock[];
  characters: NvlCharacter[];
  occurrences: NvlCharacterOccurrence[];
  outline: NvlOutlineItem[];
  stats: NvlStats;
}

export interface NvlCleanCopyResult {
  cleanText: string;
  skippedCommentCount: number;
  skippedFrontmatter: boolean;
}

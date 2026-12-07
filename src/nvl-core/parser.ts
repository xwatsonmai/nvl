import type {
  NvlBlock,
  NvlFrontmatter,
  NvlInlineComment,
  NvlOutlineItem,
  NvlStats,
} from './types.ts';

const VOLUME_NATURAL_ZH_RE =
  /^(?:第[零〇一二三四五六七八九十百千万\d]+\s*[卷部篇集]|卷[零〇一二三四五六七八九十百\d]+)(?:[\s：:·—\-].*|$)/;

const EN_NUMBER_TOKEN =
  '(?:\\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|thirty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)';

const VOLUME_NATURAL_EN_RE = new RegExp(
  `^(?:(?:part|book|volume|vol\\.?|act)\\s+${EN_NUMBER_TOKEN})(?:[\\s:：·—\\-].*|$)`,
  'i'
);

const CHAPTER_NATURAL_ZH_RE =
  /^(?:第[零〇一二三四五六七八九十百千万\d]+\s*[章回节幕折]|楔子|序章|序幕|引子|前言|尾声|终章|后记|番外)(?:[\s：:·—\-].*|$)/;

const CHAPTER_NATURAL_EN_RE = new RegExp(
  `^(?:(?:chapter|ch\\.?)\\s+${EN_NUMBER_TOKEN}|prologue|epilogue|interlude|preface|afterword)(?:[\\s:：·—\\-].*|$)`,
  'i'
);

function isNaturalVolumeHeading(text: string): boolean {
  return VOLUME_NATURAL_ZH_RE.test(text) || VOLUME_NATURAL_EN_RE.test(text);
}

function isNaturalChapterHeading(text: string): boolean {
  return CHAPTER_NATURAL_ZH_RE.test(text) || CHAPTER_NATURAL_EN_RE.test(text);
}

const SCENE_BREAK_RE = /^(?:\*\s*\*\s*\*+|\*{3,}|-{3,}|—{2,}|─{2,}|·\s*·\s*·)$/;

/**
 * 解析非暗注行上的行尾 `// 备注`（避开 `http://`、`https://` 等带冒号前缀的协议）
 */
export function extractInlineComment(
  lineText: string,
  lineStartOffset: number,
  contentStartIndex: number
): { cleanEndIndex: number; inlineComment?: NvlInlineComment } {
  for (let i = contentStartIndex; i < lineText.length - 1; i++) {
    if (lineText[i] === '/' && lineText[i + 1] === '/') {
      const prevChar = i > 0 ? lineText[i - 1] : '';
      // 避开 URL 协议如 https://
      if (prevChar === ':') {
        continue;
      }
      // 要求 // 前面是空白符，或常见句末/句中中文标点，避免误伤英文路径
      if (
        i === contentStartIndex ||
        /[\s\u3000。！？；，…”」』）)!?;,."']/.test(prevChar)
      ) {
        let trimBack = i;
        while (
          trimBack > contentStartIndex &&
          (lineText[trimBack - 1] === ' ' ||
            lineText[trimBack - 1] === '\t' ||
            lineText[trimBack - 1] === '\u3000')
        ) {
          trimBack--;
        }
        return {
          cleanEndIndex: trimBack,
          inlineComment: {
            from: lineStartOffset + trimBack,
            markerFrom: lineStartOffset + i,
            to: lineStartOffset + lineText.length,
            text: lineText.slice(i + 2).trim(),
          },
        };
      }
    }
  }
  return { cleanEndIndex: lineText.length };
}

function parseListValue(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const inner =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed;
  return inner
    .split(/[,，、]/)
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

/**
 * 解析文件顶部可选的 `--- ... ---` Frontmatter
 */
export function parseFrontmatter(lines: Array<{ text: string; from: number; to: number }>): {
  frontmatter: NvlFrontmatter;
  nextLineIndex: number;
} {
  const emptyFm: NvlFrontmatter = {
    characters: {},
    ignore: [],
  };

  if (lines.length < 2 || lines[0].text.trim() !== '---') {
    return { frontmatter: emptyFm, nextLineIndex: 0 };
  }

  let closingIdx = -1;
  for (let i = 1; i < Math.min(lines.length, 80); i++) {
    if (lines[i].text.trim() === '---') {
      closingIdx = i;
      break;
    }
  }

  if (closingIdx === -1) {
    return { frontmatter: emptyFm, nextLineIndex: 0 };
  }

  const fm: NvlFrontmatter = {
    characters: {},
    ignore: [],
    rawRange: {
      from: lines[0].from,
      to: lines[closingIdx].to,
      startLine: 1,
      endLine: closingIdx + 1,
    },
  };

  let currentSection: 'none' | 'characters' | 'ignore' = 'none';

  for (let i = 1; i < closingIdx; i++) {
    const rawLine = lines[i].text;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

    const isIndented = /^[ \t]+/.test(rawLine);

    if (!isIndented) {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) continue;
      const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
      const val = trimmed.slice(colonIdx + 1).trim();

      if (key === 'title' || key === '书名' || key === '标题') {
        fm.title = val.replace(/^['"]|['"]$/g, '');
        currentSection = 'none';
      } else if (key === 'author' || key === '作者') {
        fm.author = val.replace(/^['"]|['"]$/g, '');
        currentSection = 'none';
      } else if (key === 'characters' || key === '角色') {
        currentSection = 'characters';
        if (val) {
          for (const name of parseListValue(val)) {
            if (!fm.characters[name]) fm.characters[name] = [];
          }
        }
      } else if (key === 'ignore' || key === '排除') {
        currentSection = 'ignore';
        if (val) {
          fm.ignore.push(...parseListValue(val));
        }
      } else {
        currentSection = 'none';
      }
    } else if (currentSection === 'characters') {
      if (trimmed.startsWith('-')) {
        const name = trimmed.slice(1).trim().replace(/^['"]|['"]$/g, '');
        if (name && !fm.characters[name]) fm.characters[name] = [];
      } else {
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const mainName = trimmed
            .slice(0, colonIdx)
            .trim()
            .replace(/^['"]|['"]$/g, '');
          const aliases = parseListValue(trimmed.slice(colonIdx + 1));
          if (mainName) {
            fm.characters[mainName] = Array.from(
              new Set([...(fm.characters[mainName] || []), ...aliases])
            ).filter((a) => a !== mainName);
          }
        }
      }
    } else if (currentSection === 'ignore') {
      if (trimmed.startsWith('-')) {
        const word = trimmed.slice(1).trim().replace(/^['"]|['"]$/g, '');
        if (word) fm.ignore.push(word);
      } else {
        fm.ignore.push(...parseListValue(trimmed));
      }
    }
  }

  fm.ignore = Array.from(new Set(fm.ignore));
  return { frontmatter: fm, nextLineIndex: closingIdx + 1 };
}

/**
 * 将角色排除词或别名归并无损更新回 `.nvl` 文本的 Frontmatter 中
 */
export function updateFrontmatterInText(
  rawText: string,
  updater: (fm: NvlFrontmatter) => NvlFrontmatter
): string {
  const lines = splitLinesWithOffsets(rawText);
  const { frontmatter } = parseFrontmatter(lines);
  const nextFm = updater({
    title: frontmatter.title,
    author: frontmatter.author,
    characters: structuredClone(frontmatter.characters),
    ignore: [...frontmatter.ignore],
  });

  const yamlLines: string[] = ['---'];
  if (nextFm.title) yamlLines.push(`title: ${nextFm.title}`);
  if (nextFm.author) yamlLines.push(`author: ${nextFm.author}`);

  const charEntries = Object.entries(nextFm.characters);
  if (charEntries.length > 0) {
    yamlLines.push('characters:');
    for (const [mainName, aliases] of charEntries) {
      if (aliases.length > 0) {
        yamlLines.push(`  ${mainName}: [${aliases.join(', ')}]`);
      } else {
        yamlLines.push(`  ${mainName}: []`);
      }
    }
  }

  const uniqueIgnore = Array.from(new Set(nextFm.ignore)).filter(Boolean);
  if (uniqueIgnore.length > 0) {
    yamlLines.push(`ignore: [${uniqueIgnore.join(', ')}]`);
  }
  yamlLines.push('---');

  const serializedFm = yamlLines.join('\n');

  // 若所有配置均为空且原本就有 frontmatter，可直接移除头部
  const isAllEmpty =
    !nextFm.title &&
    !nextFm.author &&
    charEntries.length === 0 &&
    uniqueIgnore.length === 0;

  if (frontmatter.rawRange) {
    const rest = rawText.slice(frontmatter.rawRange.to);
    if (isAllEmpty) {
      return rest.replace(/^\r?\n+/, '');
    }
    return serializedFm + rest;
  }

  if (isAllEmpty) return rawText;
  const separator = rawText.startsWith('\n') ? '\n' : '\n\n';
  return serializedFm + separator + rawText;
}

export function splitLinesWithOffsets(
  rawText: string
): Array<{ text: string; from: number; to: number }> {
  const result: Array<{ text: string; from: number; to: number }> = [];
  let lineStart = 0;
  for (let i = 0; i < rawText.length; i++) {
    if (rawText[i] === '\n') {
      const lineEnd = i > 0 && rawText[i - 1] === '\r' ? i - 1 : i;
      result.push({
        text: rawText.slice(lineStart, lineEnd),
        from: lineStart,
        to: lineEnd,
      });
      lineStart = i + 1;
    }
  }
  const finalEnd =
    rawText.length > 0 && rawText[rawText.length - 1] === '\r'
      ? rawText.length - 1
      : rawText.length;
  result.push({
    text: rawText.slice(lineStart, finalEnd),
    from: lineStart,
    to: finalEnd,
  });
  return result;
}

/**
 * 解析 `.nvl` 原文结构树、目录大纲与净稿字数统计（不含角色检测，供检测器消费）
 */
export function parseNvlBlocks(rawText: string): {
  frontmatter: NvlFrontmatter;
  blocks: NvlBlock[];
  outline: NvlOutlineItem[];
  stats: NvlStats;
} {
  const lines = splitLinesWithOffsets(rawText);
  const { frontmatter, nextLineIndex } = parseFrontmatter(lines);
  const blocks: NvlBlock[] = [];
  const outline: NvlOutlineItem[] = [];

  let cleanCharCount = 0;
  let cleanCharWithPunctCount = 0;
  let cjkWordTotal = 0;
  let nonCjkWordTotal = 0;
  let paragraphCount = 0;
  let commentCount = 0;

  if (frontmatter.rawRange) {
    blocks.push({
      id: 'fm-1',
      kind: 'frontmatter',
      lineNumber: frontmatter.rawRange.startLine,
      endLineNumber: frontmatter.rawRange.endLine,
      from: frontmatter.rawRange.from,
      to: frontmatter.rawRange.to,
      rawText: rawText.slice(frontmatter.rawRange.from, frontmatter.rawRange.to),
      bodyText: '',
      bodyFrom: frontmatter.rawRange.from,
      bodyTo: frontmatter.rawRange.to,
      leadingSpaceLen: 0,
    });
  }

  for (let idx = nextLineIndex; idx < lines.length; idx++) {
    const line = lines[idx];
    const lineNum = idx + 1;
    const rawLine = line.text;

    const leadingMatch = rawLine.match(/^[ \t\u3000]+/);
    const leadingSpaceLen = leadingMatch ? leadingMatch[0].length : 0;
    const trimmed = rawLine.trim();

    if (!trimmed) {
      blocks.push({
        id: `b-${lineNum}`,
        kind: 'empty',
        lineNumber: lineNum,
        endLineNumber: lineNum,
        from: line.from,
        to: line.to,
        rawText: rawLine,
        bodyText: '',
        bodyFrom: line.from,
        bodyTo: line.to,
        leadingSpaceLen,
      });
      continue;
    }

    // 1. 整行作者暗注：`// ...`
    if (trimmed.startsWith('//')) {
      commentCount++;
      const slashOffset = rawLine.indexOf('//');
      const noteText = rawLine.slice(slashOffset + 2).trim();
      blocks.push({
        id: `b-${lineNum}`,
        kind: 'comment_line',
        lineNumber: lineNum,
        endLineNumber: lineNum,
        from: line.from,
        to: line.to,
        rawText: rawLine,
        bodyText: noteText,
        bodyFrom: line.from + slashOffset + 2,
        bodyTo: line.to,
        leadingSpaceLen,
      });
      continue;
    }

    // 2. 场景切换分割线：`***` / `---`
    if (SCENE_BREAK_RE.test(trimmed)) {
      blocks.push({
        id: `b-${lineNum}`,
        kind: 'scene_break',
        lineNumber: lineNum,
        endLineNumber: lineNum,
        from: line.from,
        to: line.to,
        rawText: rawLine,
        bodyText: trimmed,
        bodyFrom: line.from + leadingSpaceLen,
        bodyTo: line.from + leadingSpaceLen + trimmed.length,
        leadingSpaceLen,
      });
      continue;
    }

    // 3. 标记式或自然语言卷/章/小节标题
    const mdHeadingMatch = rawLine.match(/^([ \t\u3000]*)(#{1,3})\s+(.+)$/);
    if (mdHeadingMatch) {
      const prefixLen = mdHeadingMatch[1].length + mdHeadingMatch[2].length + (rawLine.slice(mdHeadingMatch[1].length + mdHeadingMatch[2].length).match(/^\s+/)?.[0].length ?? 1);
      const hashes = mdHeadingMatch[2].length;
      const { cleanEndIndex, inlineComment } = extractInlineComment(
        rawLine,
        line.from,
        prefixLen
      );
      if (inlineComment) commentCount++;
      const bodyText = rawLine.slice(prefixLen, cleanEndIndex).trimEnd();
      const kind =
        hashes === 1 ? 'volume' : hashes === 2 ? 'chapter' : 'section';

      const blockId = `b-${lineNum}`;
      blocks.push({
        id: blockId,
        kind,
        lineNumber: lineNum,
        endLineNumber: lineNum,
        from: line.from,
        to: line.to,
        rawText: rawLine,
        bodyText,
        bodyFrom: line.from + prefixLen,
        bodyTo: line.from + prefixLen + bodyText.length,
        leadingSpaceLen,
        inlineComment,
      });
      outline.push({
        id: blockId,
        kind,
        title: bodyText,
        lineNumber: lineNum,
        from: line.from,
      });
      continue;
    }

    // 自然中英文卷/章标题（中文控制在 42 字以内，英文控制在 88 字符以内，且不以句号/问号/叹号/引号结尾）
    const { cleanEndIndex, inlineComment } = extractInlineComment(
      rawLine,
      line.from,
      leadingSpaceLen
    );
    if (inlineComment) commentCount++;
    const cleanCandidate = rawLine.slice(leadingSpaceLen, cleanEndIndex).trimEnd();

    const isAsciiHeavy = /^[\x00-\x7F\s—–‘’“”…]+$/.test(cleanCandidate);
    const maxHeadingLen = isAsciiHeavy ? 88 : 42;
    const looksLikeNaturalHeading =
      cleanCandidate.length <= maxHeadingLen &&
      !/^[“"「『']/.test(cleanCandidate) &&
      !/[。！？；…”」』.!?"'’]$/.test(cleanCandidate);

    if (looksLikeNaturalHeading && isNaturalVolumeHeading(cleanCandidate)) {
      const blockId = `b-${lineNum}`;
      blocks.push({
        id: blockId,
        kind: 'volume',
        lineNumber: lineNum,
        endLineNumber: lineNum,
        from: line.from,
        to: line.to,
        rawText: rawLine,
        bodyText: cleanCandidate,
        bodyFrom: line.from + leadingSpaceLen,
        bodyTo: line.from + leadingSpaceLen + cleanCandidate.length,
        leadingSpaceLen,
        inlineComment,
      });
      outline.push({
        id: blockId,
        kind: 'volume',
        title: cleanCandidate,
        lineNumber: lineNum,
        from: line.from,
      });
      continue;
    }

    if (looksLikeNaturalHeading && isNaturalChapterHeading(cleanCandidate)) {
      const blockId = `b-${lineNum}`;
      blocks.push({
        id: blockId,
        kind: 'chapter',
        lineNumber: lineNum,
        endLineNumber: lineNum,
        from: line.from,
        to: line.to,
        rawText: rawLine,
        bodyText: cleanCandidate,
        bodyFrom: line.from + leadingSpaceLen,
        bodyTo: line.from + leadingSpaceLen + cleanCandidate.length,
        leadingSpaceLen,
        inlineComment,
      });
      outline.push({
        id: blockId,
        kind: 'chapter',
        title: cleanCandidate,
        lineNumber: lineNum,
        from: line.from,
      });
      continue;
    }

    // 4. 普通小说正文段落
    paragraphCount++;
    const wordBreakdown = countCleanWordsBreakdown(cleanCandidate);
    cleanCharCount += wordBreakdown.total;
    cjkWordTotal += wordBreakdown.cjkCount;
    nonCjkWordTotal += wordBreakdown.nonCjkWordCount;
    cleanCharWithPunctCount += countNonWhitespaceChars(cleanCandidate);
    blocks.push({
      id: `b-${lineNum}`,
      kind: 'paragraph',
      lineNumber: lineNum,
      endLineNumber: lineNum,
      from: line.from,
      to: line.to,
      rawText: rawLine,
      bodyText: cleanCandidate,
      bodyFrom: line.from + leadingSpaceLen,
      bodyTo: line.from + leadingSpaceLen + cleanCandidate.length,
      leadingSpaceLen,
      inlineComment,
    });
  }

  return {
    frontmatter,
    blocks,
    outline,
    stats: {
      cleanCharCount,
      cleanCharWithPunctCount,
      isEnglishDominant: nonCjkWordTotal > cjkWordTotal,
      rawCharCount: rawText.length,
      paragraphCount,
      commentCount,
    },
  };
}

const CJK_SINGLE_WORD_CHAR_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const UNICODE_ALNUM_CHAR_RE = /[\p{L}\p{N}]/u;

/**
 * 中英双语有效字/词数口径（同时对齐起点/番茄「作家助手」与英文小说 Word Count 标准）：
 * - 每个汉字（及日韩单字）计 1 字
 * - 连续英文单词或数字串（如 VIP、100、3.14、don't、Clara's）计 1 词
 * - 所有中英文标点符号与空白符均不计入有效字数
 */
function countCleanWordsBreakdown(text: string): {
  cjkCount: number;
  nonCjkWordCount: number;
  total: number;
} {
  const chars = Array.from(text);
  let cjkCount = 0;
  let nonCjkWordCount = 0;
  let inNonCjkWord = false;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (CJK_SINGLE_WORD_CHAR_RE.test(ch)) {
      cjkCount++;
      inNonCjkWord = false;
    } else if (UNICODE_ALNUM_CHAR_RE.test(ch)) {
      if (!inNonCjkWord) {
        nonCjkWordCount++;
        inNonCjkWord = true;
      }
    } else if (
      inNonCjkWord &&
      (ch === "'" || ch === '’' || ch === '-' || ch === '.') &&
      i + 1 < chars.length &&
      UNICODE_ALNUM_CHAR_RE.test(chars[i + 1]) &&
      !CJK_SINGLE_WORD_CHAR_RE.test(chars[i + 1])
    ) {
      // Keep internal English contractions / possessives / hyphenations / decimals as part of one word
    } else {
      inNonCjkWord = false;
    }
  }
  return {
    cjkCount,
    nonCjkWordCount,
    total: cjkCount + nonCjkWordCount,
  };
}

function countNonWhitespaceChars(text: string): number {
  let count = 0;
  for (const ch of text) {
    if (
      ch !== ' ' &&
      ch !== '\t' &&
      ch !== '\r' &&
      ch !== '\n' &&
      ch !== '\u3000'
    ) {
      count++;
    }
  }
  return count;
}

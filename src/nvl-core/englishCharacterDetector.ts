import type { NvlBlock } from './types.ts';

const LATIN_LETTER_RE = /[A-Za-z]/;
const LATIN_WORD_CHAR_RE = /[A-Za-z0-9]/;

export function isLatinTerm(term: string): boolean {
  return LATIN_LETTER_RE.test(term);
}

/**
 * 校验匹配区间是否满足单词边界：
 * - 中文/纯 CJK 词条：无需空格边界，直接通过
 * - 含拉丁字母的英文词条：左右两侧不得紧邻英文字母或数字（确保 "Ann" 不会误命中 "Banner"，同时兼容 "Ann's" 所有格）
 */
export function isValidTermBoundary(
  text: string,
  start: number,
  end: number,
  termIsLatin: boolean
): boolean {
  if (!termIsLatin) return true;
  if (start > 0 && LATIN_WORD_CHAR_RE.test(text[start - 1])) {
    return false;
  }
  if (end < text.length && LATIN_WORD_CHAR_RE.test(text[end])) {
    return false;
  }
  return true;
}

export function countBoundaryMatches(haystack: string, needle: string): number {
  if (!needle) return 0;
  const latin = isLatinTerm(needle);
  let count = 0;
  let pos = 0;
  while ((pos = haystack.indexOf(needle, pos)) !== -1) {
    const end = pos + needle.length;
    if (isValidTermBoundary(haystack, pos, end, latin)) {
      count++;
      pos = end;
    } else {
      pos += 1;
    }
  }
  return count;
}

const EN_TITLES = [
  'Mr\\.', 'Mrs\\.', 'Ms\\.', 'Miss', 'Dr\\.', 'Prof\\.', 'Professor',
  'Sir', 'Lord', 'Lady', 'Captain', 'Capt\\.', 'Inspector', 'Detective',
  'Agent', 'Officer', 'Sergeant', 'Sgt\\.', 'Colonel', 'Col\\.',
  'General', 'Gen\\.', 'Major', 'Lieutenant', 'Lt\\.', 'Commander',
  'Admiral', 'Father', 'Sister', 'Brother', 'Mother', 'Uncle', 'Aunt',
  'King', 'Queen', 'Prince', 'Princess', 'Duke', 'Duchess',
  'Master', 'Madam', 'Madame', 'Monsieur',
];

const EN_TITLE_SET_LOWER = new Set(
  EN_TITLES.map((t) => t.replace(/\\\./g, '.').toLowerCase()).flatMap((t) =>
    t.endsWith('.') ? [t, t.slice(0, -1)] : [t]
  )
);

const EN_TITLE_PREFIX_RE = new RegExp(`^(${EN_TITLES.join('|')})\\s+(.+)$`);

const EN_LEADING_STOPWORDS = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'my', 'your', 'his',
  'her', 'its', 'our', 'their', 'and', 'but', 'or', 'nor', 'yet', 'so',
  'for', 'as', 'if', 'when', 'while', 'whilst', 'where', 'after', 'before',
  'since', 'until', 'till', 'though', 'although', 'because', 'unless',
  'then', 'now', 'here', 'there', 'once', 'suddenly', 'slowly', 'quietly',
  'softly', 'finally', 'nearly', 'almost', 'still', 'just', 'only', 'even',
  'perhaps', 'maybe', 'inside', 'outside', 'behind', 'beside', 'above',
  'below', 'under', 'over', 'across', 'through', 'toward', 'towards',
  'without', 'within', 'despite', 'meanwhile', 'however', 'instead',
]);

const EN_STOPWORDS_LOWER = new Set([
  ...EN_LEADING_STOPWORDS,
  ...EN_TITLE_SET_LOWER,
  // 代词与泛指
  'i', 'me', 'mine', 'myself', 'you', 'yours', 'yourself', 'he', 'him',
  'himself', 'she', 'hers', 'herself', 'it', 'itself', 'we', 'us', 'ours',
  'ourselves', 'they', 'them', 'theirs', 'themselves', 'who', 'whom',
  'whose', 'what', 'which', 'someone', 'somebody', 'everyone', 'everybody',
  'anyone', 'anybody', 'nobody', 'nothing', 'something', 'everything',
  'anything', 'none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
  'eight', 'nine', 'ten', 'first', 'second', 'third', 'other', 'others',
  'another', 'man', 'woman', 'boy', 'girl', 'child', 'men', 'women',
  'people', 'stranger', 'figure', 'voice', 'hands', 'eyes',
  // 时间、星期、月份与结构词
  'today', 'tonight', 'tomorrow', 'yesterday', 'morning', 'afternoon',
  'evening', 'night', 'midnight', 'dawn', 'dusk', 'hour', 'hours', 'moment',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'july', 'september', 'october', 'november', 'december',
  'chapter', 'part', 'book', 'volume', 'prologue', 'epilogue', 'interlude',
  'act', 'scene', 'section',
  // 常见地名后缀、建筑、自然景物与感叹词
  'street', 'road', 'lane', 'avenue', 'square', 'bridge', 'river', 'lake',
  'sea', 'ocean', 'mountain', 'hill', 'valley', 'forest', 'woods', 'park',
  'garden', 'tower', 'castle', 'palace', 'manor', 'hall', 'house', 'abbey',
  'church', 'cathedral', 'chapel', 'station', 'harbor', 'harbour', 'port',
  'dock', 'docks', 'pier', 'wharf', 'market', 'tavern', 'inn', 'hotel',
  'shop', 'office', 'workshop', 'laboratory', 'city', 'town', 'village',
  'london', 'paris', 'england', 'britain', 'whitechapel', 'thames', 'westminster',
  'north', 'south', 'east', 'west', 'northern', 'southern', 'eastern', 'western',
  'god', 'heaven', 'hell', 'christ', 'devil', 'death', 'silence', 'darkness',
  'shadow', 'shadows', 'light', 'rain', 'fog', 'mist', 'wind', 'storm',
  'snow', 'fire', 'smoke', 'blood', 'water', 'clock', 'bell',
  'yes', 'no', 'oh', 'ah', 'well', 'please', 'thank', 'thanks', 'sorry',
  'hello', 'goodbye', 'hey', 'wait', 'stop', 'look', 'listen', 'come',
  'hush', 'damn', 'never', 'always', 'sometimes', 'often', 'again',
  'indeed', 'therefore', 'thus', 'otherwise', 'moreover', 'furthermore',
  'quickly', 'gently', 'silently', 'carefully', 'hardly', 'barely',
  'scarcely', 'really', 'actually', 'probably', 'certainly', 'surely',
]);

// 英文人名单元匹配：支持 Title + First + Last、First + Last、或单名
const EN_NAME_CORE_PATTERN = `(?:(?:${EN_TITLES.join('|')})\\s+[A-Z][a-z]{1,18}(?:\\s+[A-Z][a-z]{1,18})?|[A-Z][a-z]{1,16}(?:\\s+(?:van|von|de|St\\.)\\s+[A-Z][a-z]{1,18}|\\s+[A-Z][a-z]{1,18})?)`;

const EN_SPEECH_VERBS =
  '(?:said|asked|replied|whispered|murmured|muttered|shouted|called|cried|snapped|sighed|laughed|smiled|chuckled|added|continued|answered|growled|hissed|warned|breathed|exclaimed|demanded|inquired|remarked|observed|insisted)';

const EN_POST_QUOTE_NORMAL_RE = new RegExp(
  `(?:[",?!.—–]\\s*["”]|["”])\\s*(${EN_NAME_CORE_PATTERN})\\s+${EN_SPEECH_VERBS}\\b`,
  'g'
);

const EN_POST_QUOTE_INVERTED_RE = new RegExp(
  `(?:[",?!.—–]\\s*["”]|["”])\\s*${EN_SPEECH_VERBS}\\s+(${EN_NAME_CORE_PATTERN})\\b`,
  'g'
);

const EN_PRE_QUOTE_RE = new RegExp(
  `\\b(${EN_NAME_CORE_PATTERN})(?:\\s+[a-z]+){0,3}?\\s+${EN_SPEECH_VERBS}\\s*[,:]\\s*["“]`,
  'g'
);

const EN_SUBJECT_ACTION_RE = new RegExp(
  `\\b(${EN_NAME_CORE_PATTERN})\\s+(?:had\\s+|has\\s+|never\\s+|always\\s+|slowly\\s+|quietly\\s+|quickly\\s+|gently\\s+|carefully\\s+)?(?:looked|glanced|stared|gazed|peered|watched|turned|stepped|walked|strode|ran|stood|sat|knelt|leaned|reached|grabbed|clutched|held|lifted|lowered|raised|drew|pulled|pushed|opened|closed|nodded|shook|frowned|smiled|grinned|sighed|hesitated|froze|paused|felt|knew|thought|wondered|realized|remembered|recognized|noticed|boarded|left|arrived|returned|entered|vanished|disappeared|kept|spoke|wrote|sent)\\b`,
  'g'
);

const EN_POSSESSIVE_RE = new RegExp(
  `\\b(${EN_NAME_CORE_PATTERN})['’]s\\s+(?:eyes|eye|gaze|voice|tone|hand|hands|fingers|arm|arms|shoulder|shoulders|face|brow|forehead|lips|head|hair|chest|heart|breath|footsteps|pocket|coat|cloak|jacket|sleeve|desk|office|workshop|watch|lantern|letter|notes|blade|sword|pistol|father|mother|brother|sister|friend|partner)\\b`,
  'g'
);

const EN_OBJECT_RE = new RegExp(
  `\\b(?:toward|towards|beside|behind|told|asked|watched|followed|warned|thanked|handed|gave|(?:turned|called|spoke|nodded)\\s+to|(?:looked|stared|glanced|gazed)\\s+at)\\s+(${EN_NAME_CORE_PATTERN})\\b`,
  'g'
);

const EN_TITLED_SCAN_RE = new RegExp(
  `\\b((?:${EN_TITLES.join('|')})\\s+[A-Z][a-z]{1,18}(?:\\s+[A-Z][a-z]{1,18})?)\\b`,
  'g'
);

const EN_VOCATIVE_END_RE = /,\s+([A-Z][a-z]{2,16})[.?!]["”]/g;
const EN_VOCATIVE_START_RE = /["“]([A-Z][a-z]{2,16}),\s+[a-z]/g;

export interface EnglishDetectedCharacter {
  name: string;
  aliases: Set<string>;
  score: number;
}

function cleanEnglishCandidate(raw: string): string {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  while (
    tokens.length > 1 &&
    EN_LEADING_STOPWORDS.has(tokens[0].toLowerCase())
  ) {
    tokens.shift();
  }
  if (tokens.length === 0) return '';

  // 若末尾词是明显的地点/街道后缀（如 "Baker Street", "Whitechapel Road", "Thames River"），整词排除
  const lastLower = tokens[tokens.length - 1].toLowerCase();
  if (
    [
      'street', 'road', 'lane', 'avenue', 'square', 'bridge', 'river',
      'tower', 'hall', 'manor', 'house', 'abbey', 'church', 'station',
      'harbor', 'harbour', 'dock', 'docks', 'pier', 'yard', 'alley',
      'gate', 'park', 'city', 'woods', 'hill', 'clock',
    ].includes(lastLower)
  ) {
    return '';
  }

  return tokens.join(' ');
}

function isPlausibleEnglishName(name: string, ignoreSet: Set<string>): boolean {
  if (!name || name.length < 2 || name.length > 36) return false;
  if (ignoreSet.has(name)) return false;

  const parts = name.split(/\s+/);
  if (parts.length === 1) {
    const w = parts[0];
    if (!/^[A-Z][a-z]{1,17}$/.test(w)) return false;
    if (EN_STOPWORDS_LOWER.has(w.toLowerCase())) return false;
    return true;
  }

  // 多词名字：如果首词不是称谓，则每个大词不得是禁用非人名词
  const titleMatch = name.match(EN_TITLE_PREFIX_RE);
  const nameTokens = titleMatch ? titleMatch[2].split(/\s+/) : parts;
  for (const tok of nameTokens) {
    if (tok === 'van' || tok === 'von' || tok === 'de' || tok === 'St.') continue;
    if (!/^[A-Z][a-z]{1,18}$/.test(tok)) return false;
    if (EN_STOPWORDS_LOWER.has(tok.toLowerCase())) return false;
  }
  return true;
}

function countMidSentenceOccurrences(corpus: string, term: string): number {
  let count = 0;
  let pos = 0;
  while ((pos = corpus.indexOf(term, pos)) !== -1) {
    const end = pos + term.length;
    if (isValidTermBoundary(corpus, pos, end, true)) {
      // 检查前面最近的非空白字符是否为句中小写字母或逗号/介词，而非段首或句末标点 `. ! ? " “`
      let back = pos - 1;
      while (back >= 0 && (corpus[back] === ' ' || corpus[back] === '\t')) {
        back--;
      }
      if (back >= 0 && /[a-z,;:—–]/.test(corpus[back])) {
        count++;
      }
      pos = end;
    } else {
      pos += 1;
    }
  }
  return count;
}

/**
 * 从英文或中英混排正文中自动检测英文角色，并完成全名、单名与称谓（如 Clara Vance / Clara / Miss Vance）的智能归并
 */
export function detectEnglishCharacters(
  narrativeBlocks: NvlBlock[],
  ignoreSet: Set<string>
): EnglishDetectedCharacter[] {
  const joinedCorpus = narrativeBlocks.map((b) => b.bodyText).join('\n');
  if (!/[A-Za-z]{3}/.test(joinedCorpus)) {
    return [];
  }

  interface EnCandStats {
    name: string;
    dialogueCues: number;
    actionCues: number;
    objectCues: number;
    vocativeCues: number;
    isTitled: boolean;
    isMultiWord: boolean;
  }

  const candMap = new Map<string, EnCandStats>();

  const record = (
    raw: string,
    kind: 'dialogue' | 'action' | 'object' | 'titled' | 'vocative'
  ) => {
    const cleaned = cleanEnglishCandidate(raw);
    if (!isPlausibleEnglishName(cleaned, ignoreSet)) return;

    let entry = candMap.get(cleaned);
    if (!entry) {
      entry = {
        name: cleaned,
        dialogueCues: 0,
        actionCues: 0,
        objectCues: 0,
        vocativeCues: 0,
        isTitled: EN_TITLE_PREFIX_RE.test(cleaned),
        isMultiWord: cleaned.includes(' '),
      };
      candMap.set(cleaned, entry);
    }

    if (kind === 'dialogue') entry.dialogueCues++;
    else if (kind === 'action') entry.actionCues++;
    else if (kind === 'object') entry.objectCues++;
    else if (kind === 'vocative') entry.vocativeCues++;
    else if (kind === 'titled') entry.isTitled = true;
  };

  for (const block of narrativeBlocks) {
    if (block.kind !== 'paragraph') continue;
    const text = block.bodyText;
    if (!/[A-Za-z]/.test(text)) continue;

    for (const m of text.matchAll(EN_POST_QUOTE_NORMAL_RE)) record(m[1], 'dialogue');
    for (const m of text.matchAll(EN_POST_QUOTE_INVERTED_RE)) record(m[1], 'dialogue');
    for (const m of text.matchAll(EN_PRE_QUOTE_RE)) record(m[1], 'dialogue');
    for (const m of text.matchAll(EN_SUBJECT_ACTION_RE)) record(m[1], 'action');
    for (const m of text.matchAll(EN_POSSESSIVE_RE)) record(m[1], 'action');
    for (const m of text.matchAll(EN_OBJECT_RE)) record(m[1], 'object');
    for (const m of text.matchAll(EN_TITLED_SCAN_RE)) record(m[1], 'titled');
    for (const m of text.matchAll(EN_VOCATIVE_END_RE)) record(m[1], 'vocative');
    for (const m of text.matchAll(EN_VOCATIVE_START_RE)) record(m[1], 'vocative');
  }

  interface ScoredEnCand extends EnCandStats {
    totalFreq: number;
    midFreq: number;
    score: number;
  }

  const confirmed: ScoredEnCand[] = [];
  for (const cand of candMap.values()) {
    const totalFreq = countBoundaryMatches(joinedCorpus, cand.name);
    if (totalFreq === 0) continue;
    const midFreq = countMidSentenceOccurrences(joinedCorpus, cand.name);

    const score =
      cand.dialogueCues * 5.5 +
      cand.actionCues * 3.5 +
      cand.objectCues * 3 +
      cand.vocativeCues * 4 +
      (cand.isTitled ? 4.5 : 0) +
      (cand.isMultiWord ? 3 : 0) +
      Math.min(midFreq, 10) * 1.5 +
      Math.min(totalFreq, 15) * 1.0;

    const passes =
      cand.dialogueCues >= 1 ||
      cand.isTitled ||
      cand.vocativeCues >= 1 ||
      (cand.isMultiWord && (cand.actionCues + cand.objectCues >= 1)) ||
      (midFreq >= 1 && cand.actionCues + cand.objectCues >= 1 && score >= 6.5) ||
      (cand.actionCues >= 2 && totalFreq >= 2 && score >= 8);

    if (passes) {
      confirmed.push({ ...cand, totalFreq, midFreq, score });
    }
  }

  // 按多词全名优先（First Last 优先作为主角色名，其次 Titled Name，其次单名），方便把单名和称谓归并进来
  confirmed.sort((a, b) => {
    const aIsFullUntitled = a.isMultiWord && !a.isTitled ? 1 : 0;
    const bIsFullUntitled = b.isMultiWord && !b.isTitled ? 1 : 0;
    if (aIsFullUntitled !== bIsFullUntitled) {
      return bIsFullUntitled - aIsFullUntitled;
    }
    if (a.isMultiWord !== b.isMultiWord) {
      return (b.isMultiWord ? 1 : 0) - (a.isMultiWord ? 1 : 0);
    }
    return b.score - a.score;
  });

  const entities: EnglishDetectedCharacter[] = confirmed.map((c) => ({
    name: c.name,
    aliases: new Set<string>(),
    score: c.score,
  }));

  // 0. 若仅通过称谓检测到 "Dr. Finch" / "Mr. Darcy"，而正文中明确出现了其无称谓全名 "Elias Finch"，自动补全全名为主名
  const ADJECTIVE_PREFIXES_LOWER = new Set([
    'old', 'young', 'poor', 'dear', 'late', 'little', 'good', 'great', 'saint',
  ]);
  for (const ent of entities) {
    const tm = ent.name.match(EN_TITLE_PREFIX_RE);
    if (!tm) continue;
    const surnameTokens = tm[2].trim().split(/\s+/);
    if (surnameTokens.length !== 1) continue;
    const surname = surnameTokens[0];

    const alreadyHasFull = entities.some((other) => {
      if (other === ent || EN_TITLE_PREFIX_RE.test(other.name)) return false;
      const p = other.name.split(/\s+/);
      return p.length >= 2 && p[p.length - 1] === surname;
    });
    if (alreadyHasFull) continue;

    const fullScanRe = new RegExp(`\\b([A-Z][a-z]{2,15})\\s+${surname}\\b`, 'g');
    const foundFirstNames = new Set<string>();
    for (const fm of joinedCorpus.matchAll(fullScanRe)) {
      const firstCand = fm[1];
      const lower = firstCand.toLowerCase();
      if (
        EN_STOPWORDS_LOWER.has(lower) ||
        ADJECTIVE_PREFIXES_LOWER.has(lower) ||
        ignoreSet.has(`${firstCand} ${surname}`)
      ) {
        continue;
      }
      foundFirstNames.add(firstCand);
    }
    if (foundFirstNames.size === 1) {
      const firstName = Array.from(foundFirstNames)[0];
      const upgradedFullName = `${firstName} ${surname}`;
      ent.aliases.add(ent.name);
      ent.name = upgradedFullName;
    }
  }

  // 智能归并：
  // 1. Titled Name (如 "Miss Vance" / "Dr. Finch") 归并到唯一同姓的 Full Name (如 "Clara Vance" / "Elias Finch")
  for (let i = entities.length - 1; i >= 0; i--) {
    const ent = entities[i];
    const tm = ent.name.match(EN_TITLE_PREFIX_RE);
    if (!tm) continue;
    const restParts = tm[2].trim().split(/\s+/);
    const surname = restParts[restParts.length - 1];

    const matchingFull = entities.filter((other) => {
      if (other === ent || EN_TITLE_PREFIX_RE.test(other.name)) return false;
      const parts = other.name.split(/\s+/);
      return parts.length >= 2 && parts[parts.length - 1] === surname;
    });

    if (matchingFull.length === 1) {
      matchingFull[0].aliases.add(ent.name);
      for (const a of ent.aliases) matchingFull[0].aliases.add(a);
      entities.splice(i, 1);
    }
  }

  // 2. 单词名字（如 "Clara" 或 "Thorne"）归并到唯一匹配首名或末姓的多词角色（如 "Clara Vance" 或 "Inspector Thorne"）
  for (let i = entities.length - 1; i >= 0; i--) {
    const single = entities[i];
    if (single.name.includes(' ')) continue;

    const matchingMulti = entities.filter((other) => {
      if (other === single || !other.name.includes(' ')) return false;
      const tm = other.name.match(EN_TITLE_PREFIX_RE);
      const coreTokens = (tm ? tm[2] : other.name).trim().split(/\s+/);
      return (
        coreTokens[0] === single.name ||
        coreTokens[coreTokens.length - 1] === single.name
      );
    });

    if (matchingMulti.length === 1) {
      matchingMulti[0].aliases.add(single.name);
      entities.splice(i, 1);
    }
  }

  // 3. 反向补扫：对每个已确认的多词英文角色（如 "Clara Vance" 或 "Inspector Thorne"），
  // 检查其 FirstName / LastName 是否在正文中独立出现过（即使某一次出现没单独命中强动词锚点），自动纳入同色别名
  const claimed = new Set<string>();
  for (const e of entities) {
    claimed.add(e.name);
    for (const a of e.aliases) claimed.add(a);
  }

  for (const ent of entities) {
    if (!ent.name.includes(' ')) continue;
    const tm = ent.name.match(EN_TITLE_PREFIX_RE);
    const coreTokens = (tm ? tm[2] : ent.name).trim().split(/\s+/);
    const subParts = [coreTokens[0], coreTokens[coreTokens.length - 1]];

    for (const part of subParts) {
      if (
        !part ||
        part.length < 3 ||
        claimed.has(part) ||
        ignoreSet.has(part) ||
        EN_STOPWORDS_LOWER.has(part.toLowerCase())
      ) {
        continue;
      }
      // 确保没有其他多词角色共享该名/姓
      const shared = entities.some((other) => {
        if (other === ent) return false;
        return other.name.split(/\s+/).includes(part);
      });
      if (shared) continue;

      const fullFreq = countBoundaryMatches(joinedCorpus, ent.name);
      let coveredByAliases = fullFreq;
      for (const a of ent.aliases) {
        if (a.split(/\s+/).includes(part)) {
          coveredByAliases += countBoundaryMatches(joinedCorpus, a);
        }
      }
      const partTotalFreq = countBoundaryMatches(joinedCorpus, part);
      if (partTotalFreq > coveredByAliases) {
        ent.aliases.add(part);
        claimed.add(part);
      }
    }
  }

  return entities;
}

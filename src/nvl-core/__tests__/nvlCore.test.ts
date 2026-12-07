import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  applyAnnotationSuggestionToText,
  buildCrossChapterCharacterReferences,
  extractCleanCopyText,
  parseNvlDocument,
  resolveAnnotationsForDocument,
  updateFrontmatterInText,
} from '../index.ts';

const SAMPLE_ZERO_CONFIG_NVL = `第一卷 江南烟雨

第一章 夜雨青萍

许久之后，檐外的雨声渐渐密了。石桌上摆着一盏微凉的残茶，周围安静得只能听见江水拍岸的声音。
// 伏笔：开篇茶盏里其实下了无色无味的醉仙散
沈青舟站在窗前，目光落在远处的乌篷船上。 // 注意描写沈青舟袖口暗纹
“他们已经到朱雀街了。”陆昭宁推门而入，轻轻收起油纸伞，神色微变。
沈青舟转身看向陆昭宁，淡淡道：“周捕头那边怎么说？”
“周捕头让人封了南门，”陆昭宁走到桌边坐下，低声道，“不过沈公子，我总觉得今夜有些不对劲。”
// 这里节奏放缓，引出阿狸登场
角落里忽然传来一声轻响。阿狸抬起头看着两人，小声问道：“陆姑娘，我们还要等裴玄回来吗？”
裴玄并没有回来，门外只有冷风掠过石阶。裴玄昨日曾对沈青舟说过，城北必有变故。

***

第二幕参考资料可见 https://example.com/lore/qingping 切勿外传。`;

test('parseNvlDocument: recognizes natural headings, scene breaks, comments, and URLs safely', () => {
  const doc = parseNvlDocument(SAMPLE_ZERO_CONFIG_NVL);

  assert.equal(doc.outline.length, 2);
  assert.equal(doc.outline[0].kind, 'volume');
  assert.equal(doc.outline[0].title, '第一卷 江南烟雨');
  assert.equal(doc.outline[1].kind, 'chapter');
  assert.equal(doc.outline[1].title, '第一章 夜雨青萍');

  const sceneBreaks = doc.blocks.filter((b) => b.kind === 'scene_break');
  assert.equal(sceneBreaks.length, 1);

  // 2 full-line // comments + 1 inline // comment = 3 comments total; https:// URL must NOT be treated as comment
  assert.equal(doc.stats.commentCount, 3);
  const urlPara = doc.blocks.find((b) => b.rawText.includes('https://example.com'));
  assert.ok(urlPara);
  assert.equal(urlPara.inlineComment, undefined);
  assert.ok(urlPara.bodyText.includes('https://example.com/lore/qingping'));

  // Verify cleanCharCount strictly counts paragraph body words excluding punctuation, titles & comments
  const headingOnlyDoc = parseNvlDocument(
    '第一卷 烟雨\n\n第一章 青萍\n\n// 暗注十个字不计入\n你好世界。\n“呜～～～”拿了个VIP卡，走了100米！'
  );
  assert.equal(headingOnlyDoc.stats.cleanCharCount, 14);
  assert.equal(headingOnlyDoc.stats.cleanCharWithPunctCount, 26);
});

test('detectCharacters: zero-config auto-detects real characters, links honorific aliases, and rejects common words', () => {
  const doc = parseNvlDocument(SAMPLE_ZERO_CONFIG_NVL);
  const detectedNames = doc.characters.map((c) => c.name);

  assert.ok(detectedNames.includes('沈青舟'), 'Should detect 沈青舟');
  assert.ok(detectedNames.includes('陆昭宁'), 'Should detect 陆昭宁');
  assert.ok(detectedNames.includes('周捕头'), 'Should detect 周捕头');
  assert.ok(detectedNames.includes('阿狸'), 'Should detect non-surname character 阿狸');
  assert.ok(detectedNames.includes('裴玄'), 'Should detect 裴玄');

  // Verify automatic honorific alias linking
  const shen = doc.characters.find((c) => c.name === '沈青舟');
  assert.ok(shen?.aliases.includes('沈公子'), '沈公子 should auto-merge into 沈青舟');

  const lu = doc.characters.find((c) => c.name === '陆昭宁');
  assert.ok(lu?.aliases.includes('陆姑娘'), '陆姑娘 should auto-merge into 陆昭宁');

  // Verify zero false positives on surname-homograph non-name words
  for (const falseWord of ['许久', '石桌', '周围', '江水', '冷风', '石阶']) {
    assert.ok(
      !detectedNames.includes(falseWord),
      `Should NOT misdetect common word "${falseWord}" as character`
    );
  }

  // Verify character occurrences never land inside // comments
  const commentBlocks = new Set(
    doc.blocks.filter((b) => b.kind === 'comment_line').map((b) => b.id)
  );
  for (const occ of doc.occurrences) {
    assert.ok(!commentBlocks.has(occ.blockId), 'Should not highlight inside comment lines');
    // Inline comment check
    const block = doc.blocks.find((b) => b.id === occ.blockId);
    if (block?.inlineComment) {
      assert.ok(
        occ.to <= block.inlineComment.from,
        'Should not highlight inside trailing inline comment'
      );
    }
  }
});

test('extractCleanCopyText: skips frontmatter, full-line // notes, and trailing // notes for publication platforms', () => {
  const nvlWithFm = `---
title: 夜雨青萍
author: 玄
ignore: [朱雀街]
---

# 第一章 夜雨青萍

// 开篇定调：冷雨夜
　　沈青舟站在窗前。 // 袖口暗纹伏笔
“你来了。”陆昭宁轻声道。
// 结尾留钩子`;

  const res = extractCleanCopyText(nvlWithFm);
  assert.equal(res.skippedFrontmatter, true);
  assert.equal(res.skippedCommentCount, 3);
  assert.ok(!res.cleanText.includes('//'));
  assert.ok(!res.cleanText.includes('title:'));
  assert.ok(!res.cleanText.includes('袖口暗纹伏笔'));
  assert.equal(
    res.cleanText,
    `第一章 夜雨青萍\n\n沈青舟站在窗前。\n“你来了。”陆昭宁轻声道。`
  );
});

test('updateFrontmatterInText: cleanly persists ignore words and alias merges', () => {
  const updated = updateFrontmatterInText(SAMPLE_ZERO_CONFIG_NVL, (fm) => ({
    ...fm,
    title: '夜雨青萍',
    characters: {
      ...fm.characters,
      沈青舟: ['沈公子', '青舟剑客'],
    },
    ignore: [...fm.ignore, '周捕头'],
  }));

  const doc = parseNvlDocument(updated);
  assert.equal(doc.frontmatter.title, '夜雨青萍');
  assert.ok(!doc.characters.some((c) => c.name === '周捕头'));
  const shen = doc.characters.find((c) => c.name === '沈青舟');
  assert.ok(shen?.aliases.includes('青舟剑客'));
});

test('buildCrossChapterCharacterReferences: aggregates across chapters & aliases and extracts clean sandwich context', () => {
  const ch1 = fs.readFileSync(
    new URL('../../../examples/01_夜雨青萍.nvl', import.meta.url),
    'utf8'
  );
  const ch2 = fs.readFileSync(
    new URL('../../../examples/02_古渡孤舟.nvl', import.meta.url),
    'utf8'
  );

  // Even when Cmd+Clicking on an alias ("沈公子" or "枯木客"), it resolves canonical name & all aliases across chapters
  const report = buildCrossChapterCharacterReferences(
    [
      { fileId: 'ch-1', fileName: '01_夜雨青萍.nvl', content: ch1 },
      { fileId: 'ch-2', fileName: '02_古渡孤舟.nvl', content: ch2 },
    ],
    '沈公子'
  );

  assert.equal(report.characterName, '沈青舟');
  assert.ok(report.allAliases.includes('沈公子'));
  assert.ok(report.allAliases.includes('青舟'));
  assert.equal(report.chapterCount, 2);
  assert.equal(report.totalOccurrences, 13);
  assert.equal(report.groups[0].isFirstAppearanceChapter, true);
  assert.equal(report.groups[1].isFirstAppearanceChapter, false);

  // Ensure context snippets never leak // author comments
  for (const grp of report.groups) {
    for (const item of grp.items) {
      assert.ok(!item.beforeContext.includes('//'));
      assert.ok(!item.afterContext.includes('//'));
      assert.ok(!item.currentPrefix.includes('//'));
      assert.ok(!item.currentSuffix.includes('//'));
    }
  }
});

test('annotations: resolves both external JSON quote anchors and inline // @typo directives, and applies suggestions cleanly', () => {
  const sample = `第一章 寒江

阿狸一直在拔弄炭盆。
// @typo("拔弄炭盆" -> "拨弄炭盆"): 形近字勘误
周捕头守住巷口，连一只夜猫都飞不出去。`;

  const doc = parseNvlDocument(sample);
  const resolved = resolveAnnotationsForDocument(doc, [
    {
      id: 'ext-1',
      kind: 'polish',
      quote: '连一只夜猫都飞不出去',
      suggestion: '连一只夜鸦都掠不过去',
      comment: '意象优化',
    },
  ]);

  assert.equal(resolved.length, 2);
  const typoAnn = resolved.find((a) => a.kind === 'typo')!;
  const polishAnn = resolved.find((a) => a.kind === 'polish')!;

  assert.equal(typoAnn.origin, 'directive');
  assert.equal(sample.slice(typoAnn.from, typoAnn.to), '拔弄炭盆');
  assert.equal(polishAnn.origin, 'external');
  assert.equal(sample.slice(polishAnn.from, polishAnn.to), '连一只夜猫都飞不出去');

  // Verify clean copy completely skips // @typo directive line
  const cleanBefore = extractCleanCopyText(sample);
  assert.ok(!cleanBefore.cleanText.includes('@typo'));

  // Apply directive suggestion -> replaces typo AND removes the // @typo line cleanly
  const afterTypoFix = applyAnnotationSuggestionToText(sample, typoAnn);
  assert.ok(afterTypoFix.includes('一直在拨弄炭盆。'));
  assert.ok(!afterTypoFix.includes('@typo'));
});

test('English fiction support: natural headings, word count, auto-alias merging, and strict word boundaries', () => {
  const enText = fs.readFileSync(
    new URL(
      '../../../examples/04_The_Clockmaker_of_Whitechapel.nvl',
      import.meta.url
    ),
    'utf8'
  );
  const doc = parseNvlDocument(enText);

  // 1. Natural English volume & chapter headings
  assert.equal(doc.outline.length, 2);
  assert.equal(doc.outline[0].kind, 'volume');
  assert.equal(doc.outline[0].title, 'Part I: The Brass Meridian');
  assert.equal(doc.outline[1].kind, 'chapter');
  assert.equal(doc.outline[1].title, 'Chapter 4: The Clockmaker of Whitechapel');

  // Ensure ordinary sentences starting with "Chapter 3..." are NOT misclassified as headings
  const sentenceCheck = parseNvlDocument(
    'Prologue\n\nChapter 3 of the old manual was torn out.'
  );
  assert.equal(sentenceCheck.outline.length, 1);
  assert.equal(sentenceCheck.outline[0].title, 'Prologue');

  // 2. English Word Count mode
  assert.equal(doc.stats.isEnglishDominant, true);
  assert.ok(doc.stats.cleanCharCount > 200 && doc.stats.cleanCharCount < 300);

  // 3. English character auto-detection & full-name / honorific / given-name merging
  const clara = doc.characters.find((c) => c.name === 'Clara Vance');
  assert.ok(clara, 'Should detect Clara Vance');
  assert.ok(clara.aliases.includes('Clara'), 'Should merge Clara');
  assert.ok(clara.aliases.includes('Miss Vance'), 'Should merge Miss Vance');

  const thorne = doc.characters.find((c) => c.name === 'Inspector Thorne');
  assert.ok(thorne, 'Should detect Inspector Thorne');
  assert.ok(thorne.aliases.includes('Thorne'), 'Should merge Thorne');

  const finch = doc.characters.find((c) => c.name === 'Elias Finch');
  assert.ok(finch, 'Should upgrade & detect Elias Finch');
  assert.ok(finch.aliases.includes('Dr. Finch'), 'Should merge Dr. Finch');
  assert.ok(finch.aliases.includes('Elias'), 'Should merge Elias');

  const ann = doc.characters.find((c) => c.name === 'Ann');
  assert.ok(ann, 'Should detect Ann');
  assert.equal(ann.count, 3, 'Ann should match exactly 3 standalone occurrences and never inside "banners" or "uncanny"');

  // 4. Cross-chapter reference lookup by English honorific alias ("Miss Vance" -> "Clara Vance")
  const refReport = buildCrossChapterCharacterReferences(
    [{ fileId: 'ch-4', fileName: '04_The_Clockmaker_of_Whitechapel.nvl', content: enText }],
    'Miss Vance'
  );
  assert.equal(refReport.characterName, 'Clara Vance');
  assert.equal(refReport.totalOccurrences, 7);
});




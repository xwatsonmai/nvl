import type { NvlAnnotationInput } from './nvl-core/index.ts';

/**
 * 预置的 AI 审校与剧情讨论批注示例（演示外部 AI / Agent 通过标准 JSON 接口推送的效果）
 */
export const INITIAL_AI_ANNOTATIONS: Record<string, NvlAnnotationInput[]> = {
  'ch-1': [
    {
      id: 'ai-101',
      kind: 'plot',
      quote: '那枚缺了一角的开元通宝',
      lineHint: 6,
      author: 'AI 剧情顾问',
      comment:
        '核心道具锚点已记录：后续第十二章漕帮总舵主遗物登场时，需保持“唐代开元通宝、仅缺一角”的物理特征一致。',
    },
    {
      id: 'ai-102',
      kind: 'polish',
      quote: '连一只夜猫都飞不出去',
      lineHint: 8,
      suggestion: '连一只夜鸦都掠不过去',
      author: 'AI 润色建议',
      comment:
        '“夜猫”搭配动词“飞”意象略显跳脱；改为“夜鸦掠不过去”更契合临安寒雨宵禁的肃杀氛围。',
    },
    {
      id: 'ai-103',
      kind: 'typo',
      quote: '拔弄炭盆',
      lineHint: 12,
      suggestion: '拨弄炭盆',
      author: 'AI 字词勘误',
      comment: '形近字误用：“拔”为抽拔之意，此处翻动炭火应为“拨弄”。',
    },
  ],
  'ch-2': [
    {
      id: 'ai-201',
      kind: 'polish',
      quote: '鱼竿上连鱼线都没有',
      lineHint: 15,
      suggestion: '竹竿尽头空空荡荡，竟连一根鱼线也无',
      author: 'AI 润色建议',
      comment: '可顺势拉长镜头停顿感，凸显枯木客独钓寒江的诡谲气场。',
    },
    {
      id: 'ai-202',
      kind: 'plot',
      quote: '单枪匹马闯进了水师旧船坞',
      lineHint: 20,
      author: 'AI 剧情顾问',
      comment:
        '时间线核对：第一章提到城北“漕仓”起火，此处大衍神君指出裴玄实则去了“水师旧船坞”，正好构成声东击西的暗线呼应。',
    },
  ],
  'ch-3': [
    {
      id: 'ai-301',
      kind: 'plot',
      quote: '上面还有半枚不属于他的指纹',
      lineHint: 11,
      author: 'AI 悬疑顾问',
      comment:
        '线索高亮：建议在第五章法医比对环节回收这半枚指纹，确认其属于三年前白塔事故的失踪人员。',
    },
  ],
  'ch-4': [
    {
      id: 'ai-401',
      kind: 'typo',
      quote: 'recieved',
      lineHint: 10,
      suggestion: 'received',
      author: 'AI Proofreader',
      comment: 'Classic "i before e except after c" spelling error: "recieved" → "received".',
    },
    {
      id: 'ai-402',
      kind: 'polish',
      quote: 'walked toward the cellar stairs',
      lineHint: 18,
      suggestion: 'descended toward the narrow cellar steps',
      author: 'AI Line Editor',
      comment: 'Stronger directional verb heightens the claustrophobic descent into the vault.',
    },
    {
      id: 'ai-403',
      kind: 'plot',
      quote: 'frozen at seventeen minutes past midnight',
      lineHint: 6,
      author: 'AI Continuity Check',
      comment: 'Timeline anchor: Keep 00:17 consistent when revisiting the Thames observatory blackout in Chapter 9.',
    },
  ],
};

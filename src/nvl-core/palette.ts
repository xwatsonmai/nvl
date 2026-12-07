import type { NvlMineralColor } from './types.ts';

/**
 * 严格对齐轻阅 (Viewer / DESIGN.md) 的 7 色低饱和矿物色板
 * 在晨雾纸张 (#FAF9F6) 与沉静石墨 (#1F2022) 底色上温润不刺眼
 */
export const NVL_MINERAL_PALETTE: NvlMineralColor[] = [
  {
    id: 'slate-blue',
    label: '板岩蓝',
    lightText: '#356084',
    lightBg: 'rgba(61, 106, 146, 0.085)',
    lightUnderline: 'rgba(61, 106, 146, 0.36)',
    darkText: '#8FB3D6',
    darkBg: 'rgba(143, 179, 214, 0.12)',
    darkUnderline: 'rgba(143, 179, 214, 0.42)',
  },
  {
    id: 'plum-purple',
    label: '灰梅紫',
    lightText: '#814774',
    lightBg: 'rgba(138, 79, 125, 0.085)',
    lightUnderline: 'rgba(138, 79, 125, 0.35)',
    darkText: '#C99CBE',
    darkBg: 'rgba(195, 151, 184, 0.12)',
    darkUnderline: 'rgba(195, 151, 184, 0.42)',
  },
  {
    id: 'sage-green',
    label: '鼠尾草绿',
    lightText: '#466F42',
    lightBg: 'rgba(79, 122, 74, 0.085)',
    lightUnderline: 'rgba(79, 122, 74, 0.35)',
    darkText: '#A8C498',
    darkBg: 'rgba(168, 192, 152, 0.12)',
    darkUnderline: 'rgba(168, 192, 152, 0.42)',
  },
  {
    id: 'terracotta',
    label: '陶土橙',
    lightText: '#965828',
    lightBg: 'rgba(160, 97, 46, 0.085)',
    lightUnderline: 'rgba(160, 97, 46, 0.36)',
    darkText: '#DDA37B',
    darkBg: 'rgba(217, 160, 122, 0.12)',
    darkUnderline: 'rgba(217, 160, 122, 0.42)',
  },
  {
    id: 'ash-cyan',
    label: '灰青',
    lightText: '#356E6C',
    lightBg: 'rgba(63, 122, 120, 0.085)',
    lightUnderline: 'rgba(63, 122, 120, 0.35)',
    darkText: '#88C1BC',
    darkBg: 'rgba(134, 189, 184, 0.12)',
    darkUnderline: 'rgba(134, 189, 184, 0.42)',
  },
  {
    id: 'ochre-gold',
    label: '赭石黄',
    lightText: '#7E6227',
    lightBg: 'rgba(138, 109, 47, 0.085)',
    lightUnderline: 'rgba(138, 109, 47, 0.36)',
    darkText: '#DBC28C',
    darkBg: 'rgba(216, 192, 138, 0.12)',
    darkUnderline: 'rgba(216, 192, 138, 0.42)',
  },
  {
    id: 'cinnabar',
    label: '朱砂',
    lightText: '#A14336',
    lightBg: 'rgba(176, 74, 60, 0.08)',
    lightUnderline: 'rgba(176, 74, 60, 0.34)',
    darkText: '#E28E82',
    darkBg: 'rgba(224, 136, 123, 0.12)',
    darkUnderline: 'rgba(224, 136, 123, 0.42)',
  },
];

/**
 * 基于角色主名生成稳定哈希，配合已用色位做最少冲突分配，
 * 确保打字过程中新增或减少其他词时，既有主要角色的色彩保持稳定。
 */
export function hashCharacterName(name: string): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function assignStableColors<T extends { name: string }>(
  items: T[]
): Array<T & { colorIndex: number; color: NvlMineralColor }> {
  const paletteLen = NVL_MINERAL_PALETTE.length;
  const usedSlots = new Set<number>();

  return items.map((item) => {
    const preferred = hashCharacterName(item.name) % paletteLen;
    let chosen = preferred;
    if (usedSlots.size < paletteLen) {
      while (usedSlots.has(chosen)) {
        chosen = (chosen + 1) % paletteLen;
      }
      usedSlots.add(chosen);
    }
    return {
      ...item,
      colorIndex: chosen,
      color: NVL_MINERAL_PALETTE[chosen],
    };
  });
}

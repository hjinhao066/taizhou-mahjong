// 桌景、正面、牌背策略三项才是一套。即使当前同色，“随牌材”与独立指定也要保留。
export const SCENES = ['moon', 'rail', 'whale', 'cat', 'court', 'firebird', 'koi', 'crane', 'dragon'] as const;
export const CLOTHS = ['jade', 'night', 'autumn', 'purple', 'tide', 'grove', 'plum', 'sand', 'stars'] as const;
export const SKINS = [...SCENES, ...CLOTHS];
export const FINS = ['ivory', 'pearl', 'porcelain', 'celadon', 'glacier', 'agate'] as const;
// 牌背只有纯色（12-14 老大：图案牌背叠成一排看不清）。id 不与牌材重名，旧存值才能分清含义。
export const BACKS = ['pine', 'navy', 'wine', 'bone', 'ink', 'honey', 'violet', 'azure'] as const;
export type Finish = typeof FINS[number];
export type Back = typeof BACKS[number];
export type Look = readonly [typeof SKINS[number], Finish, Back | 'match'];
export type Favorites = { sets: Look[]; only: boolean };
// 「随牌材」配的牌背与这款牌材的底座同色。
export const MATCH: Record<Finish, Back> = {
  ivory: 'honey', pearl: 'violet', porcelain: 'navy', celadon: 'pine', glacier: 'azure', agate: 'wine',
};
export const DEFAULT_FIN: Finish = 'ivory';
// 碳纤维（amber）和榫接竹（bamboo）12-14 下架，存过的换成默认牌材。
export function toFinish(v: unknown): Finish | null {
  if (v === 'amber' || v === 'bamboo') return DEFAULT_FIN;
  return FINS.find(f => f === v) ?? null;
}
// 旧牌背按牌材取名（橘猫=ivory…），换成同色系纯色；两款下架牌材的牌背回到「随牌材」。
const LEGACY_BACK: Record<string, Back | 'match'> = {
  ivory: 'honey', pearl: 'violet', porcelain: 'navy', celadon: 'pine', glacier: 'azure', agate: 'wine',
  amber: 'match', bamboo: 'match',
};
export function toBack(v: unknown): Back | 'match' | null {
  if (v === 'match') return 'match';
  if (typeof v === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_BACK, v)) return LEGACY_BACK[v];
  return BACKS.find(b => b === v) ?? null;
}
export function backOf(fin: Finish, back: Back | 'match'): Back { return back === 'match' ? MATCH[fin] : back; }
const defaults: Look[] = [
  ['moon', 'ivory', 'match'], ['rail', 'glacier', 'ink'], ['whale', 'pearl', 'match'], ['cat', 'glacier', 'match'],
  ['court', 'ivory', 'pine'], ['firebird', 'agate', 'match'], ['koi', 'celadon', 'match'], ['crane', 'porcelain', 'match'],
];

export function lookId(set: Look) { return set.join('/'); }

// 收藏里的旧值就地换新；无法识别的整套丢掉。
function migrate(v: unknown): Look | null {
  if (!Array.isArray(v) || v.length !== 3 || !SKINS.includes(v[0])) return null;
  const tiles = toFinish(v[1]);
  let reverse = toBack(v[2]);
  // 旧牌背换出来正好是这款的随牌材色（如奶油瓷配橘猫），记成随牌材，和同款的随牌材收藏合并
  if (tiles && reverse && reverse !== 'match' && reverse !== v[2] && reverse === MATCH[tiles]) reverse = 'match';
  return tiles && reverse ? [v[0], tiles, reverse] : null;
}

export function readFavorites(raw: string): Favorites {
  const sets: Look[] = [];
  try {
    const data = raw && JSON.parse(raw);
    if (Array.isArray(data?.sets)) {
      const seen = new Set<string>();
      for (const raw of data.sets) {
        const set = migrate(raw);
        if (!set || seen.has(lookId(set))) continue;
        seen.add(lookId(set));
        sets.push(set);
      }
      return { sets, only: sets.length > 0 && data.only === true };
    }
  } catch { /* 无法解析的本地设置按未收藏处理 */ }
  return { sets, only: false };
}

export function nextLook(current: Look, { sets, only }: Favorites): Look {
  if (only && sets.length) {
    const id = lookId(current);
    const i = sets.findIndex(s => lookId(s) === id);
    return sets[(i + 1) % sets.length];
  }
  // 没有启用收藏轮换时，沿用原来的八套和按桌景定位的顺序。
  const i = defaults.findIndex(s => s[0] === current[0]);
  return defaults[(i + 1) % defaults.length];
}

// 相比本页上次读到的版本，只重放本页的增删和开关，保留其他标签页刚保存的搭配。
export function mergeFavorites(base: Favorites, desired: Favorites, latest: Favorites): Favorites {
  const before = new Set(base.sets.map(lookId));
  const after = new Set(desired.sets.map(lookId));
  const sets = latest.sets.filter(s => !before.has(lookId(s)) || after.has(lookId(s)));
  const kept = new Set(sets.map(lookId));
  for (const set of desired.sets) {
    if (!before.has(lookId(set)) && !kept.has(lookId(set))) sets.push(set);
  }
  const only = desired.only === base.only ? latest.only : desired.only;
  return { sets, only: sets.length > 0 && only };
}

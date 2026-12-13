// 桌景、正面、牌背策略三项才是一套。即使当前同色，“随牌材”与独立指定也要保留。
export const SCENES = ['moon', 'rail', 'whale', 'cat', 'court', 'firebird', 'koi', 'crane', 'dragon'] as const;
export const CLOTHS = ['jade', 'night', 'autumn', 'purple', 'tide', 'grove', 'plum', 'sand', 'stars'] as const;
export const SKINS = [...SCENES, ...CLOTHS];
export const FINS = ['ivory', 'pearl', 'porcelain', 'celadon', 'glacier', 'amber', 'bamboo', 'agate'] as const;
type Finish = typeof FINS[number];
export type Look = readonly [typeof SKINS[number], Finish, Finish | 'match'];
export type Favorites = { sets: Look[]; only: boolean };
const defaults: Look[] = [
  ['moon', 'ivory', 'match'], ['rail', 'bamboo', 'match'], ['whale', 'pearl', 'match'], ['cat', 'glacier', 'match'],
  ['court', 'amber', 'match'], ['firebird', 'agate', 'match'], ['koi', 'celadon', 'match'], ['crane', 'porcelain', 'match'],
];

export function lookId(set: Look) { return set.join('/'); }

function valid(v: unknown): v is Look {
  return Array.isArray(v) && v.length === 3 && SKINS.includes(v[0]) &&
    FINS.includes(v[1]) && (v[2] === 'match' || FINS.includes(v[2]));
}

export function readFavorites(raw: string): Favorites {
  const sets: Look[] = [];
  try {
    const data = raw && JSON.parse(raw);
    if (Array.isArray(data?.sets)) {
      const seen = new Set<string>();
      for (const set of data.sets) {
        if (!valid(set) || seen.has(lookId(set))) continue;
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

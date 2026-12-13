// 斗地主的牌（前后端共用）。一副 54 张，两副 108 张。
// 牌号 id = 副号 × 54 + 序号；序号 0–51 是 3…2 四种花色（(点数 − 3) × 4 + 花色），52 小王，53 大王。
// 点数 rank：3–10 照写，J 11、Q 12、K 13、A 14、2 15、小王 16、大王 17。

export const RANK_MIN = 3, RANK_A = 14, RANK_2 = 15, RANK_SJ = 16, RANK_BJ = 17;
export const RANKS = 18; // 计数数组按点数下标，0–2 不用
export const SUITS = ['s', 'h', 'c', 'd'] as const; // 黑桃 红心 梅花 方块；王的花色记 4

export const deckSize = (decks: number) => 54 * decks;
export const rankOf = (id: number): number => {
  const i = id % 54;
  return i < 52 ? 3 + (i >> 2) : i === 52 ? RANK_SJ : RANK_BJ;
};
export const suitOf = (id: number): number => {
  const i = id % 54;
  return i < 52 ? i & 3 : 4;
};
export const isJoker = (id: number) => id % 54 >= 52;
/** 红色牌：红心、方块、大王 */
export const isRed = (id: number) => { const s = suitOf(id); return s === 1 || s === 3 || rankOf(id) === RANK_BJ; };

export const RANK_LABEL: Record<number, string> = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};
export const RANK_LABEL_EN: Record<number, string> = { ...RANK_LABEL, 16: 'Black Joker', 17: 'Red Joker' };

/** 点数计数：cnt[rank] = 张数 */
export function countsOf(ids: readonly number[]): number[] {
  const c = new Array(RANKS).fill(0);
  for (const id of ids) c[rankOf(id)]++;
  return c;
}

/** 牌面排序：点数从大到小，同点按花色（手里从左往右大到小，和常见斗地主一样） */
export function sortCards(ids: readonly number[]): number[] {
  return ids.slice().sort((a, b) => rankOf(b) - rankOf(a) || suitOf(a) - suitOf(b) || a - b);
}

/** 理牌：张数多的在前（炸弹、三张、对子、单张），同张数按点数大到小 */
export function sortByCount(ids: readonly number[]): number[] {
  const c = countsOf(ids);
  return ids.slice().sort((a, b) => {
    const ra = rankOf(a), rb = rankOf(b);
    const ca = ra >= RANK_SJ ? 1 : c[ra], cb = rb >= RANK_SJ ? 1 : c[rb];
    return cb - ca || rb - ra || suitOf(a) - suitOf(b) || a - b;
  });
}

/** 文字：「3 3 3 4」「大王 小王」，测试和日志用 */
export function cardsText(ids: readonly number[], en = false): string {
  const L = en ? RANK_LABEL_EN : RANK_LABEL;
  return sortCards(ids).map((id) => L[rankOf(id)]).join(' ');
}

/** 测试用：按点数串造牌。"33344 5 6 7 8 9 T J Q K A 2 X D"：T=10，X=小王，D=大王；空格忽略 */
export function parseRanks(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.replace(/\s+/g, '')) {
    const r = ch === 'T' ? 10 : ch === 'J' ? 11 : ch === 'Q' ? 12 : ch === 'K' ? 13 : ch === 'A' ? 14 : ch === '2' ? 15 : ch === 'X' ? 16 : ch === 'D' ? 17 : Number(ch);
    if (!(r >= 3 && r <= 17)) throw new Error('bad rank ' + ch);
    out.push(r);
  }
  return out;
}

/** 按点数从牌堆里挑具体的牌（每种点数用掉一张换下一张），测试和机器人用 */
export function pickIds(ranks: readonly number[], pool: readonly number[]): number[] | null {
  const used = new Set<number>();
  const out: number[] = [];
  for (const r of ranks) {
    const id = pool.find((x) => !used.has(x) && rankOf(x) === r);
    if (id === undefined) return null;
    used.add(id); out.push(id);
  }
  return out;
}

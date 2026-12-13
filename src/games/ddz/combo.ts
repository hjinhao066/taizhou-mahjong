// 牌型判定、比大小、找能压过的组合（DDZ.md 第 1.3、2.3 节）。只看点数，不看花色。
import { countsOf, RANK_2, RANK_A, RANK_BJ, RANK_SJ, RANKS } from './cards';
import type { DdzRules } from './rules';

export type ComboType =
  | 'single' | 'pair' | 'trio' | 'trio1' | 'trio2'
  | 'straight' | 'pairChain' | 'plane' | 'plane1' | 'plane2'
  | 'four2' | 'four22' | 'bomb' | 'rocket';

export interface Combo {
  type: ComboType;
  /** 主牌点数：单、对、三、炸弹是那个点数；顺子、连对、飞机是最大那一节 */
  main: number;
  /** 顺子几张、连对几对、飞机几个三张；其他是 1 */
  len: number;
  /** 一共几张 */
  n: number;
  /** 炸弹的大小：0 = 不是炸弹；炸弹之间比这个，越大越大 */
  power: number;
}

/** 炸弹大小。经典：普通炸弹 100+点数，王炸（大小王）1000。
 *  四人两副（DDZ.md 2.3）：先比张数（4 张 < 5 张 < … < 8 张），同张数比点数；只有四张王（天王炸）是王炸，最大。
 *  两张小王、两张大王是普通对子；一大一小、三张王不成牌。 */
export function bombPowerOf(size: number, rank: number, R: DdzRules): number {
  if (R.decks === 1) return 100 + rank;
  return size * 100 + rank;
}
export function jokerPower(n: number, R: DdzRules): number {
  if (R.decks === 1) return n === 2 ? 1000 : 0;
  return n === 4 ? 10000 : 0;
}

/** 打出这个炸弹，倍数乘几（DDZ.md 1.5、2.5） */
export function bombMult(c: Combo, R: DdzRules): number {
  if (!c.power) return 1;
  if (R.bombScale === 'double') return 2;
  if (c.type === 'rocket' || c.n >= 8) return 3;
  return c.n >= 6 ? 2 : 1;
}

const isChainRank = (r: number) => r >= 3 && r <= RANK_A;

/** 一手牌的所有解释（同一手牌可能有几种：333444555666 是四连飞机，也是三连飞机带三张单） */
export function parseAll(ids: readonly number[], R: DdzRules): Combo[] {
  return parseCounts(countsOf(ids), ids.length, R);
}

export function parseCounts(cnt: readonly number[], n: number, R: DdzRules): Combo[] {
  const out: Combo[] = [];
  if (n === 0) return out;
  const jokers = cnt[RANK_SJ] + cnt[RANK_BJ];
  const ranks: number[] = [];
  for (let r = 3; r < RANKS; r++) if (cnt[r]) ranks.push(r);
  const pushC = (type: ComboType, main: number, len = 1, power = 0) => out.push({ type, main, len, n, power });

  // 王炸：全是王
  if (jokers === n) {
    const p = jokerPower(n, R);
    if (p && (R.decks === 2 ? n === 4 : cnt[RANK_SJ] === 1 && cnt[RANK_BJ] === 1)) pushC('rocket', RANK_BJ, 1, p);
  }
  // 同一个点数
  if (ranks.length === 1) {
    const r = ranks[0];
    if (n === 1) pushC('single', r);
    else if (n === 2) pushC('pair', r);
    else if (n === 3 && r < RANK_SJ) pushC('trio', r);
    else if (n >= 4 && r < RANK_SJ && (R.decks === 1 ? n === 4 : n <= 8)) pushC('bomb', r, 1, bombPowerOf(n, r, R));
    return out;
  }
  if (jokers === n) return out; // 小王 + 大王：经典只算王炸，两副牌里不成牌
  // 顺子、连对
  const consecutive = ranks.every((r, i) => isChainRank(r) && (i === 0 || r === ranks[i - 1] + 1));
  if (consecutive) {
    if (ranks.every((r) => cnt[r] === 1) && n >= R.minStraight) pushC('straight', ranks[ranks.length - 1], n);
    if (ranks.every((r) => cnt[r] === 2) && ranks.length >= R.minPairChain) pushC('pairChain', ranks[ranks.length - 1], ranks.length);
  }
  const rocketIn = (c: readonly number[]) => c[RANK_SJ] > 0 && c[RANK_BJ] > 0;
  // 三带一、三带二
  if (n === 4 && R.trioSingle) {
    for (const r of ranks) if (cnt[r] === 3 && r < RANK_SJ) pushC('trio1', r);
  }
  if (n === 5) {
    for (const r of ranks) if (cnt[r] === 3 && r < RANK_SJ) {
      const o = ranks.find((x) => x !== r)!;
      if (ranks.length === 2 && cnt[o] === 2) pushC('trio2', r);
    }
  }
  // 四带二：两张单牌（不能是大小王；是不是可以是一对看 fourTwoPair）或两对（不同点数，不能把炸弹拆成两对）
  if (R.fourWithTwo && R.decks === 1) {
    for (const r of ranks) if (cnt[r] === 4) {
      const rest = cnt.slice(); rest[r] = 0;
      if (n === 6 && (R.kickerRocket || !rocketIn(rest)) && (R.fourTwoPair || rest.every((c) => c <= 1))) pushC('four2', r);
      if (n === 8 && rest.every((c) => c === 0 || c === 2)) pushC('four22', r);
    }
  }
  // 飞机：k 个连续的三张，可带 k 张单或 k 对
  for (let hi = RANK_A; hi >= 3 + 1; hi--) {
    for (let k = R.minPlane; hi - k + 1 >= 3; k++) {
      let ok = true;
      for (let r = hi - k + 1; r <= hi; r++) if (cnt[r] < 3) { ok = false; break; }
      if (!ok) break;
      const rest = cnt.slice();
      for (let r = hi - k + 1; r <= hi; r++) rest[r] -= 3;
      const left = n - 3 * k;
      // 翅膀不能和飞机本身同点、不能是拆开的炸弹、单牌翅膀不能同时有大小王（DDZ.md 1.3）
      let body = false;
      for (let r = hi - k + 1; r <= hi; r++) if (rest[r]) body = true;
      if (left === 0) pushC('plane', hi, k);
      else if (body) { /* 翅膀和机身同点 */ }
      else if (left === k && R.trioSingle) {
        if ((R.kickerRocket || !rocketIn(rest)) && rest.every((c) => c < 4)) pushC('plane1', hi, k);
      } else if (left === 2 * k) {
        // 两副牌：两对王（天王炸拆开）也不能一起当翅膀
        if (rest.every((c) => c === 0 || c === 2) && (R.kickerRocket || !(rest[RANK_SJ] && rest[RANK_BJ]))) pushC('plane2', hi, k);
      }
    }
  }
  return out;
}

/** a 能不能压 b */
export function beats(a: Combo, b: Combo): boolean {
  if (a.power || b.power) return a.power > b.power;
  return a.type === b.type && a.len === b.len && a.n === b.n && a.main > b.main;
}

const TYPE_ORDER: ComboType[] = ['rocket', 'bomb', 'plane', 'plane2', 'plane1', 'pairChain', 'straight', 'four22', 'four2', 'trio2', 'trio1', 'trio', 'pair', 'single'];
/** 几种解释里挑一种当这手牌的牌型：炸弹优先，再按飞机 > 连对 > 顺子 > …，同类长的、大的优先 */
export function pickCombo(all: Combo[]): Combo | null {
  if (!all.length) return null;
  return all.slice().sort((x, y) => y.power - x.power || y.len - x.len || TYPE_ORDER.indexOf(x.type) - TYPE_ORDER.indexOf(y.type) || y.main - x.main)[0];
}

/** 这手牌能不能出：首出任何合法牌型都行；跟牌要压过上一手。返回按哪种牌型算，不能出返回 null */
export function playAs(ids: readonly number[], prev: Combo | null, R: DdzRules): Combo | null {
  const all = parseAll(ids, R);
  return pickCombo(prev ? all.filter((c) => beats(c, prev)) : all);
}

// ---------- 找能出的组合（提示、电脑用）：在点数计数上找，返回点数列表 ----------

export interface Play { ranks: number[]; combo: Combo }

/** 带牌的代价：越小越先拿来当翅膀（落单的小牌最便宜，拆对、拆三张、2 和王贵） */
function kickerCost(cnt: readonly number[], r: number, unit: 1 | 2): number {
  let c = r;
  if (r >= RANK_2) c += 30;
  const k = cnt[r];
  if (unit === 1) c += k === 1 ? 0 : k === 2 ? 25 : k === 3 ? 45 : 80;
  else c += k === 2 ? 0 : k === 3 ? 30 : 70;
  return c;
}

/** 从 cnt（已扣掉主体）里挑 k 份翅膀：unit=1 单张，unit=2 对子。
 *  先用不同点数（代价低的先拿）；不同点数不够时，单张翅膀可以同一点数拿多张，最多 cap 张
 *  （飞机带单 3 张，四带二看 fourTwoPair 给 2 或 1），比如 555666+JJ（DDZ.md 1.3）。
 *  对子翅膀每个点数只出一对。挑不出返回 null */
export function pickKickers(cnt: readonly number[], k: number, unit: 1 | 2, R: DdzRules, avoid: readonly number[] = [], cap = 1): number[] | null {
  const units: { r: number; cost: number }[] = [];
  for (let r = 3; r < RANKS; r++) {
    if (avoid.includes(r) || cnt[r] < unit) continue;
    const copies = unit === 2 ? 1 : Math.min(cnt[r], Math.max(1, cap));
    for (let i = 0; i < copies; i++) units.push({ r, cost: kickerCost(cnt, r, unit) + i * 100 });
  }
  units.sort((a, b) => a.cost - b.cost);
  const out: number[] = [];
  let sj = false, bj = false;
  for (const { r } of units) {
    if (out.length === k) break;
    if (unit === 1 && !R.kickerRocket && ((r === RANK_SJ && bj) || (r === RANK_BJ && sj))) continue;
    if (r === RANK_SJ) sj = true;
    if (r === RANK_BJ) bj = true;
    out.push(r);
  }
  if (out.length < k) return null;
  return out.flatMap((r) => (unit === 1 ? [r] : [r, r]));
}

const rep = (r: number, n: number) => new Array(n).fill(r);

/** 所有炸弹（含王炸），按 power 从小到大 */
export function bombsOf(cnt: readonly number[], R: DdzRules): Play[] {
  const out: Play[] = [];
  for (let r = 3; r <= RANK_2; r++) {
    if (R.decks === 1) { if (cnt[r] === 4) out.push({ ranks: rep(r, 4), combo: { type: 'bomb', main: r, len: 1, n: 4, power: bombPowerOf(4, r, R) } }); }
    else for (let s = 4; s <= cnt[r]; s++) out.push({ ranks: rep(r, s), combo: { type: 'bomb', main: r, len: 1, n: s, power: bombPowerOf(s, r, R) } });
  }
  const sj = cnt[RANK_SJ], bj = cnt[RANK_BJ];
  if (R.decks === 1) { if (sj && bj) out.push({ ranks: [RANK_SJ, RANK_BJ], combo: { type: 'rocket', main: RANK_BJ, len: 1, n: 2, power: jokerPower(2, R) } }); }
  else if (sj === 2 && bj === 2) out.push({ ranks: [RANK_SJ, RANK_SJ, RANK_BJ, RANK_BJ], combo: { type: 'rocket', main: RANK_BJ, len: 1, n: 4, power: jokerPower(4, R) } });
  return out.sort((a, b) => a.combo.power - b.combo.power);
}

/** 某种牌型、某个主牌点数、某个长度：在 cnt 里凑出来（带牌按代价挑），凑不出返回 null */
export function build(cnt: readonly number[], type: ComboType, main: number, len: number, R: DdzRules): Play | null {
  const c = cnt.slice();
  const take = (r: number, n: number) => { if (c[r] < n) return false; c[r] -= n; return true; };
  let ranks: number[] = [];
  const lo = main - len + 1;
  switch (type) {
    case 'single': if (!take(main, 1)) return null; ranks = [main]; break;
    case 'pair': if (!take(main, 2)) return null; ranks = [main, main]; break;
    case 'trio': case 'trio1': case 'trio2': {
      if (main >= RANK_SJ || !take(main, 3)) return null;
      ranks = rep(main, 3);
      if (type !== 'trio') {
        const k = pickKickers(c, 1, type === 'trio1' ? 1 : 2, R, [main]);
        if (!k) return null;
        ranks.push(...k);
      }
      break;
    }
    case 'straight': case 'pairChain': case 'plane': case 'plane1': case 'plane2': {
      const per = type === 'straight' ? 1 : type === 'pairChain' ? 2 : 3;
      if (main > RANK_A || lo < 3) return null;
      for (let r = lo; r <= main; r++) { if (!take(r, per)) return null; ranks.push(...rep(r, per)); }
      if (type === 'plane1' || type === 'plane2') {
        const avoid: number[] = [];
        for (let r = lo; r <= main; r++) avoid.push(r);
        const k = pickKickers(c, len, type === 'plane1' ? 1 : 2, R, avoid, 3);
        if (!k) return null;
        ranks.push(...k);
      }
      break;
    }
    case 'four2': case 'four22': {
      if (!take(main, 4)) return null;
      ranks = rep(main, 4);
      const k = pickKickers(c, 2, type === 'four2' ? 1 : 2, R, [main], R.fourTwoPair ? 2 : 1);
      if (!k) return null;
      ranks.push(...k);
      break;
    }
    default: return null;
  }
  const n = ranks.length;
  const combo = pickCombo(parseCounts(countsOf2(ranks), n, R).filter((x) => x.type === type && x.main === main && x.len === len));
  return combo ? { ranks, combo } : null;
}

/** 点数列表的计数 */
export function countsOf2(ranks: readonly number[]): number[] {
  const c = new Array(RANKS).fill(0);
  for (const r of ranks) c[r]++;
  return c;
}

/** 能压过 prev 的所有出法（同牌型从小到大，然后炸弹从小到大）；prev 为空返回空（首出另算） */
export function followPlays(cnt: readonly number[], prev: Combo, R: DdzRules): Play[] {
  const out: Play[] = [];
  if (!prev.power) {
    const hiMax = prev.type === 'single' || prev.type === 'pair' ? RANK_BJ : prev.type === 'straight' || prev.type === 'pairChain' || prev.type.startsWith('plane') ? RANK_A : RANK_2;
    for (let m = prev.main + 1; m <= hiMax; m++) {
      const p = build(cnt, prev.type, m, prev.len, R);
      if (p && beats(p.combo, prev)) out.push(p);
    }
  }
  for (const b of bombsOf(cnt, R)) if (beats(b.combo, prev)) out.push(b);
  return out;
}

// 斗地主规则电脑（零 token，DDZ.md 第 4.2 节）。只看公开信息：自己的手牌、打出过的牌、各家剩几张、底牌（亮过）、桌上这一手。
// 拆牌：把手牌拆成最少的几手（顺子、连对、飞机、炸弹、三带、对、单），出牌时尽量不拆坏；
// 跟牌：能顺着压就压，压不住、或者要拆坏好几手的看情况不要；对手快走完了才拆牌、上炸弹；
// 农民之间：队友出的牌不压（除非自己能一把走完），队友快走完时喂小牌。
import { countsOf, deckSize, pickIds, rankOf, RANK_2, RANK_A, RANK_BJ, RANK_SJ, RANKS } from './cards';
import { beats, bombsOf, build, followPlays, parseCounts, pickCombo, pickKickers, type Combo, type Play } from './combo';
import { bidOptions, canPass, type DdzAction, type DdzGame, type Trick } from './game';
import type { DdzRules } from './rules';

/** 电脑能看到的全部信息（不含别人的手牌） */
export interface BotView {
  rules: DdzRules;
  seat: number;
  hand: number[];
  phase: DdzGame['phase'];
  landlord: number;
  /** 各家剩几张 */
  counts: number[];
  /** 打出过的牌 */
  played: number[];
  /** 底牌：定了地主以后才公开 */
  bottom: number[];
  lead: Trick | null;
  canPass: boolean;
  bidOptions: number[];
  /** 叫分：当前最高分 */
  bestBid: number;
}

export function botView(g: DdzGame, s: number): BotView {
  return {
    rules: g.rules, seat: s, hand: g.hands[s].slice(), phase: g.phase, landlord: g.landlord,
    counts: g.hands.map((h) => h.length), played: g.played.slice(),
    bottom: g.landlord >= 0 ? g.bottom.slice() : [],
    lead: g.lead ? { seat: g.lead.seat, cards: g.lead.cards.slice(), combo: { ...g.lead.combo } } : null,
    canPass: canPass(g, s), bidOptions: bidOptions(g, s), bestBid: g.bid.best,
  };
}

// ---------- 拆牌 ----------
interface Dec { turns: number; smalls: number; plays: Play[] }
const MEMO_MAX = 60000;
const memo = new Map<string, Dec>();

function better(a: Dec, b: Dec) { return a.turns !== b.turns ? a.turns < b.turns : a.smalls < b.smalls; }

/** 没有顺子、连对、飞机时：三张带最便宜的单或对，剩下对子、单张各一手 */
function baseDec(cnt: number[], R: DdzRules): Dec {
  const c = cnt.slice();
  const plays: Play[] = [];
  const trios: number[] = [];
  for (let r = 3; r <= RANK_2; r++) if (c[r] === 3) trios.push(r);
  for (const r of trios) {
    c[r] = 0;
    // 带一张不大的单牌（2 和王不随便当翅膀），没有就带对子，都没有就光出三张
    let k: number[] | null = null;
    const single = R.trioSingle ? lowest(c, 1) : -1;
    const pair = lowest(c, 2);
    if (single >= 0 && single < RANK_2 && (pair < 0 || single <= pair + 2)) k = [single];
    else if (pair >= 0 && pair < RANK_2) k = [pair, pair];
    if (k) for (const x of k) c[x]--;
    const ranks = [r, r, r, ...(k ?? [])];
    plays.push({ ranks, combo: { type: !k ? 'trio' : k.length === 1 ? 'trio1' : 'trio2', main: r, len: 1, n: ranks.length, power: 0 } });
  }
  let smalls = 0;
  for (let r = 3; r < RANKS; r++) {
    if (c[r] === 2) plays.push({ ranks: [r, r], combo: { type: 'pair', main: r, len: 1, n: 2, power: 0 } });
    else if (c[r] === 1) { plays.push({ ranks: [r], combo: { type: 'single', main: r, len: 1, n: 1, power: 0 } }); if (r < 11) smalls++; }
    else if (c[r] > 0) {
      // 三张以上的残留（两副牌拆剩的）：按对子和单张算
      for (let i = 0; i < Math.floor(c[r] / 2); i++) plays.push({ ranks: [r, r], combo: { type: 'pair', main: r, len: 1, n: 2, power: 0 } });
      if (c[r] % 2) { plays.push({ ranks: [r], combo: { type: 'single', main: r, len: 1, n: 1, power: 0 } }); if (r < 11) smalls++; }
    }
  }
  return { turns: plays.length, smalls, plays };
}
function lowest(c: number[], k: number): number {
  for (let r = 3; r < RANKS; r++) if (c[r] === k) return r;
  return -1;
}

function dfs(cnt: number[], R: DdzRules): Dec {
  const key = R.mode + ':' + cnt.join('');
  const hit = memo.get(key);
  if (hit) return hit;
  let best = baseDec(cnt, R);
  const tryChain = (per: number, minLen: number, type: Combo['type']) => {
    for (let lo = 3; lo <= RANK_A - minLen + 1; lo++) {
      let len = 0;
      while (lo + len <= RANK_A && cnt[lo + len] >= per) len++;
      for (let L = minLen; L <= len; L++) {
        const rest = cnt.slice();
        const ranks: number[] = [];
        for (let r = lo; r < lo + L; r++) { rest[r] -= per; for (let i = 0; i < per; i++) ranks.push(r); }
        const variants: { ranks: number[]; rest: number[]; type: Combo['type'] }[] = [{ ranks, rest, type }];
        if (per === 3) {
          const avoid = Array.from({ length: L }, (_, i) => lo + i);
          for (const unit of [1, 2] as const) {
            if (unit === 1 && !R.trioSingle) continue;
            const k = pickKickers(rest, L, unit, R, avoid, 3);
            if (!k || k.some((x) => x >= RANK_2)) continue;
            const r2 = rest.slice();
            for (const x of k) r2[x]--;
            variants.push({ ranks: [...ranks, ...k], rest: r2, type: unit === 1 ? 'plane1' : 'plane2' });
          }
        }
        for (const v of variants) {
          const sub = dfs(v.rest, R);
          const cand: Dec = { turns: sub.turns + 1, smalls: sub.smalls, plays: [{ ranks: v.ranks, combo: { type: v.type, main: lo + L - 1, len: L, n: v.ranks.length, power: 0 } }, ...sub.plays] };
          if (better(cand, best)) best = cand;
        }
      }
    }
  };
  tryChain(3, R.minPlane, 'plane');
  tryChain(2, R.minPairChain, 'pairChain');
  tryChain(1, R.minStraight, 'straight');
  if (memo.size > MEMO_MAX) memo.clear();
  memo.set(key, best);
  return best;
}

/** 把手牌（点数计数）拆成最少的几手：先拿出炸弹和王炸，其余找最好的拆法 */
export function decompose(cnt: readonly number[], R: DdzRules): Dec {
  const c = cnt.slice();
  // 同一个点数整个当一个炸弹（两副牌 6 张 7 就是一个 6 炸）；王全拿来当王炸
  const all = bombsOf(c, R);
  const bombs: Play[] = [];
  for (let r = 3; r <= RANK_2; r++) {
    const b = all.filter((x) => x.combo.type === 'bomb' && x.combo.main === r).pop();
    if (b) { c[r] -= b.ranks.length; bombs.push(b); }
  }
  const rk = all.filter((x) => x.combo.type === 'rocket').pop();
  if (rk) { for (const r of rk.ranks) c[r]--; bombs.push(rk); }
  const d = dfs(c, R);
  return { turns: d.turns + bombs.length, smalls: d.smalls, plays: [...d.plays, ...bombs] };
}

// ---------- 记牌 ----------
/** 对手（以及队友）手里可能有的牌：整副 − 我的手牌 − 打出过的（地主手里的底牌也算在里面，没打出的话） */
function unknownCounts(v: BotView): number[] {
  const mine = new Set(v.hand), out = new Set(v.played);
  const c = new Array(RANKS).fill(0);
  for (let id = 0; id < deckSize(v.rules.decks); id++) if (!mine.has(id) && !out.has(id)) c[rankOf(id)]++;
  return c;
}

/** 别人能不能压住这一手（只按牌算，不管在谁手里） */
function beatable(play: Combo, unk: readonly number[], R: DdzRules): boolean {
  return followPlays(unk, play, R).length > 0;
}

// ---------- 叫地主 ----------
export function handStrength(hand: readonly number[], R: DdzRules): number {
  const cnt = countsOf(hand);
  let s = 0;
  s += cnt[RANK_BJ] * 4 + cnt[RANK_SJ] * 3 + cnt[RANK_2] * 2 + cnt[RANK_A] * 0.8;
  const d = decompose(cnt, R);
  for (const p of d.plays) if (p.combo.power) s += p.combo.type === 'rocket' ? 2 : 4;
  // 手数越少越好：经典 17 张一般 7–9 手；两副牌 25 张一般 10–13 手
  const par = R.decks === 1 ? 8 : 12;
  s += (par - d.turns) * 1.2;
  return s;
}

function decideBid(v: BotView): DdzAction {
  const opts = v.bidOptions;
  // 地主多拿底牌：先粗算底牌带来的好处（平均每张算 0.5 分）
  const s = handStrength(v.hand, v.rules) + v.rules.bottom * 0.3;
  if (v.rules.bidMode === 'rob') return { type: 'bid', v: s >= 9 ? 1 : 0 };
  const want = s >= 12 ? 3 : s >= 10 ? 2 : s >= 8 ? 1 : 0;
  const pick = Math.min(want, v.rules.maxBid);
  return { type: 'bid', v: opts.includes(pick) && pick > 0 ? pick : 0 };
}

// ---------- 出牌 ----------
const enemiesOf = (v: BotView) => Array.from({ length: v.rules.players }, (_, i) => i).filter((i) => i !== v.seat && (v.seat === v.landlord || i === v.landlord));
const mateOf = (v: BotView, s: number) => v.seat !== v.landlord && s !== v.landlord && s !== v.seat;
const nextSeat = (v: BotView, s: number) => (s + 1) % v.rules.players;

function toAction(v: BotView, ranks: number[]): DdzAction {
  // 具体出哪几张：同点数里随便哪张都一样，取花色小的
  const ids = pickIds(ranks, v.hand.slice().sort((a, b) => a - b));
  return ids ? { type: 'play', cards: ids } : { type: 'pass' };
}

function leadChoice(v: BotView): Play {
  const R = v.rules;
  const cnt = countsOf(v.hand);
  // 整手就是一手合法的牌：直接出完（拆牌为了好算会把带 2、带王的翅膀拆开，漏掉这种一把走，找虫 12-13）
  const whole = pickCombo(parseCounts(cnt, v.hand.length, R));
  if (whole) return { ranks: v.hand.map(rankOf), combo: whole };
  const d = decompose(cnt, R);
  if (d.plays.length === 1) return d.plays[0];
  const unk = unknownCounts(v);
  const enemies = enemiesOf(v);
  const enemyMin = Math.min(...enemies.map((e) => v.counts[e]));
  // 两手以内：先出别人压不住的那手（炸弹留到最后也一样走得掉）
  if (d.plays.length === 2) {
    const sure = d.plays.find((p) => !beatable(p.combo, unk, R));
    if (sure) return sure;
  }
  // 队友（农民）在我下家、只剩一两张：喂最小的单张/对子
  const nx = nextSeat(v, v.seat);
  if (mateOf(v, nx) && v.counts[nx] <= 2) {
    const want = v.counts[nx] === 1 ? 1 : 2;
    for (let r = 3; r < RANKS; r++) if (cnt[r] >= want) return { ranks: new Array(want).fill(r), combo: { type: want === 1 ? 'single' : 'pair', main: r, len: 1, n: want, power: 0 } };
  }
  const normal = d.plays.filter((p) => !p.combo.power);
  const pool = normal.length ? normal : d.plays;
  // 对手只剩 1 张：别出单张（真要出就出最大的）；只剩 2 张：别出对子
  const risky = (p: Play) => (enemyMin === 1 && p.combo.type === 'single') || (enemyMin === 2 && p.combo.type === 'pair');
  const safe = pool.filter((p) => !risky(p));
  if (!safe.length) {
    const singles = pool.filter((p) => p.combo.type === 'single').sort((a, b) => b.combo.main - a.combo.main);
    if (singles.length && enemyMin === 1) return singles[0];
    return pool.slice().sort((a, b) => b.combo.main - a.combo.main)[0];
  }
  // 先出小的；同样小的先出张数多的（顺子、飞机、三带一下走好几张）；别人压不住的大牌留着收回出牌权
  const score = (p: Play) => p.combo.main * 2 - Math.min(p.combo.n, 8) * 1.5 + (beatable(p.combo, unk, R) ? 0 : 12);
  return safe.slice().sort((a, b) => score(a) - score(b))[0];
}

function followChoice(v: BotView): Play | null {
  const R = v.rules;
  const lead = v.lead!;
  const cnt = countsOf(v.hand);
  const all = followPlays(cnt, lead.combo, R);
  if (!all.length) return null;
  // 一把出完
  const finish = all.find((p) => p.ranks.length === v.hand.length);
  if (finish) return finish;
  const base = decompose(cnt, R).turns;
  const enemies = enemiesOf(v);
  const enemyMin = Math.min(...enemies.map((e) => v.counts[e]));
  const fromMate = mateOf(v, lead.seat);
  const restTurns = (p: Play) => {
    const c = cnt.slice();
    for (const r of p.ranks) c[r]--;
    return decompose(c, R).turns;
  };
  // 队友出的：不压。除非地主就在我后面、队友这手很小、地主快走完了——那就顶一下
  if (fromMate) {
    const landlordNext = nextSeat(v, v.seat) === v.landlord;
    if (!(landlordNext && v.counts[v.landlord] <= 2 && lead.combo.main < 12)) return null;
    const top = all.filter((p) => !p.combo.power).pop();
    return top ?? null;
  }
  const urgent = v.counts[lead.seat] <= 4 || enemyMin <= 2;
  // 普通牌别拆炸弹、王炸（对手快走完了才拆）
  const keep = all.filter((p) => !p.combo.power && !breaksBomb(p, cnt, R));
  const normal = keep.length || !urgent ? keep : all.filter((p) => !p.combo.power);
  const scored = normal.map((p) => ({ p, t: restTurns(p) })).sort((a, b) => a.t - b.t || a.p.combo.main - b.p.combo.main);
  for (const { p, t } of scored) {
    // 顺着压：不拆坏（剩下的手数比原来少一手）
    if (t <= base - 1) {
      // 牌还多的时候，别拿 2、王去压小单张小对子（农民跟地主顶牌除外）
      const big = p.combo.main >= RANK_2 && (p.combo.type === 'single' || p.combo.type === 'pair');
      if (big && !urgent && v.hand.length > 6 && lead.combo.main < 11 && v.seat !== v.landlord && !isLandlordLead(v)) continue;
      if (big && !urgent && v.hand.length > 8 && lead.combo.main < 10) continue;
      return p;
    }
  }
  // 对手快走完了：拆也要压，压最大的
  if (urgent && scored.length) return scored.slice().sort((a, b) => b.p.combo.main - a.p.combo.main)[0].p;
  // 拆一手能压、而且是地主在出牌（农民要顶）：拆
  if (scored.length && scored[0].t <= base && (isLandlordLead(v) || v.seat === v.landlord) && v.hand.length > 4) return scored[0].p;
  // 炸弹：对手快走完、或者炸完自己两手以内能走完
  const bombs = all.filter((p) => p.combo.power);
  if (bombs.length) {
    const b = bombs[0];
    if (urgent || restTurns(b) <= 2) return b;
  }
  return null;
}
const isLandlordLead = (v: BotView) => v.lead?.seat === v.landlord;
/** 这手普通牌会不会把手里的炸弹或王炸拆掉 */
function breaksBomb(p: Play, cnt: readonly number[], R: DdzRules): boolean {
  const used = new Array(RANKS).fill(0);
  for (const r of p.ranks) used[r]++;
  for (let r = 3; r <= RANK_2; r++) if (used[r] && cnt[r] >= 4 && cnt[r] - used[r] < 4) return true;
  const jokers = cnt[RANK_SJ] + cnt[RANK_BJ];
  const rocket = R.decks === 1 ? cnt[RANK_SJ] && cnt[RANK_BJ] : jokers === 4;
  return !!rocket && used[RANK_SJ] + used[RANK_BJ] > 0;
}

/** 电脑这一步 */
export function decideView(v: BotView): DdzAction {
  if (v.phase === 'bid') return decideBid(v);
  if (!v.lead || !v.canPass) {
    const p = leadChoice(v);
    return toAction(v, p.ranks);
  }
  const p = followChoice(v);
  return p ? toAction(v, p.ranks) : { type: 'pass' };
}

export function decide(g: DdzGame, s: number): DdzAction {
  return decideView(botView(g, s));
}

// ---------- 给真人的提示 ----------
/** 提示：首出给电脑会出的那手，再依次给拆牌里的其他几手；跟牌给所有能压的（从小到大，炸弹最后） */
export function hints(g: DdzGame, s: number): number[][] {
  const v = botView(g, s);
  const R = v.rules;
  const cnt = countsOf(v.hand);
  const pool = v.hand.slice().sort((a, b) => a - b);
  let plays: Play[];
  if (!v.lead || !v.canPass) {
    const first = leadChoice(v);
    const rest = decompose(cnt, R).plays.filter((p) => p !== first).sort((a, b) => a.combo.power - b.combo.power || a.combo.main - b.combo.main);
    plays = [first, ...rest];
  } else plays = followPlays(cnt, v.lead.combo, R);
  const seen = new Set<string>();
  const out: number[][] = [];
  for (const p of plays) {
    const k = p.ranks.slice().sort((a, b) => a - b).join(',');
    if (seen.has(k)) continue;
    seen.add(k);
    const ids = pickIds(p.ranks, pool);
    if (ids) out.push(ids);
  }
  return out;
}

export { beats, build };

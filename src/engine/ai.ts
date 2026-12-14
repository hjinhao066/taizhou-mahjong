// 规则电脑（不调用大模型）：会算差几张、有效进张，懂留番牌、做一色、碰碰胡，有人听了会防守。
//
// 公平红线：电脑只用 buildView 交出来的东西做决定。buildView 只读公开信息（河、亮出的牌、花、翻出的得、
// 牌墙剩几张、骰子、名牌上的「听」）加自己的手牌，不读别人的暗手、暗杠是什么、牌墙顺序。
// test/bot-ai.test.ts 里有「只改别人暗手和牌墙，决定必须一模一样」的测试。
//
// 打法：每次决定先按牌型和局势选「求胡」或「做大」（中途会转向），人设只是偏好，
// 再加一点按本局骰子算出的随机性（偶尔赌一把大的）。
import { isTenpai, kindAs, legal, type Action, type Game, type Legal } from './game';
import type { MeldType } from './score';
import { need, needPlan, ukeire, type PlanKind } from './ai-eval';
import { GREEN, KINDS, RED, WHITE, isSuit, isTerminalOrHonor, kindOf, seatWind } from './tiles';

// ---------- 公开视图 ----------
export interface PubMeld { type: MeldType; kind: number } // 别人的暗杠 kind = -1（看不到）
export interface SeatPub { melds: PubMeld[]; discards: number[]; flowers: number; tenpai: boolean }
export interface View {
  seat: number; dealer: number; handSize: number;
  deKind: number; flowerKind: number;
  /** 13 张版白板当哪种牌（RULES.md 6），-1 没有；whiteIsFlower=false 时白板不当花 */
  whiteAs?: number; whiteIsFlower?: boolean;
  /** 自己的手牌（实体牌号） */
  hand: number[];
  /** 每家公开的东西（自己那家的暗杠 kind 是知道的） */
  pub: SeatPub[];
  /** 每种牌我看得见几张：自己的手牌 + 河 + 亮出的牌 + 花 + 翻出的得 */
  visible: number[];
  /** 牌墙离流局还能摸几张 */
  wallLeft: number;
  /** 开局后过了几张牌（算巡数用） */
  taken: number;
  myTurn: boolean;
  L: Legal;
  /** 正在等人要的那张牌（吃碰杠胡）的 kind，没有为 -1 */
  claimKind: number;
  /** 本局这一家的随机数（只由骰子、翻出的得、座位算出，公开且每局固定） */
  roll: number;
}

function hashRoll(xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) h = Math.imul(h ^ (x + 7), 0x01000193);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 名牌「听」的缓存：同样的手牌、同样的得和花，结果一样（判听要试 34 种牌，最费时） */
const tenpaiMemo = new Map<string, boolean>();
function tenpaiOf(g: Game, s: number): boolean {
  // 先用快的「差几张」筛：差的不是 1 张就肯定没听（只有差 1 张时才用引擎的 isTenpai 精确判，含「只听花」这种）
  const c = new Array(KINDS).fill(0);
  let W = 0;
  for (const t of g.p[s].hand) { const k = kindOf(t); if (k === g.deKind) W++; else c[kindAs(g, t)]++; }
  if (need(c, W, (g.rules.handSize === 13 ? 4 : 5) - g.p[s].melds.length) !== 1) return false;
  const key = g.deKind + ':' + g.flowerKind + ':' + (g.whiteAs ?? -1) + ':' + g.p[s].hand.map(kindOf).sort((a, b) => a - b).join(',');
  let t = tenpaiMemo.get(key);
  if (t === undefined) {
    t = isTenpai(g, s);
    if (tenpaiMemo.size >= 50000) tenpaiMemo.clear();
    tenpaiMemo.set(key, t);
  }
  return t;
}

export function buildView(g: Game, seat: number): View {
  const visible = new Array(KINDS).fill(0);
  const me = g.p[seat];
  // 13 张版白板顶替：白板记在它当的那种牌上，得记在白板那格（反正没有牌当白板用），进张、剩几张都按这个算
  const wa = g.whiteAs ?? -1;
  const vk = (t: number) => (kindOf(t) === g.deKind && wa >= 0 ? WHITE : kindAs(g, t));
  for (const t of me.hand) visible[vk(t)]++;
  if (g.deTile >= 0) visible[vk(g.deTile)]++;
  const pub: SeatPub[] = g.p.map((p, s) => {
    for (const t of p.discards) visible[vk(t)]++;
    for (const t of p.flowers) visible[vk(t)]++;
    const melds: PubMeld[] = p.melds.map((m) => {
      const hidden = m.type === 'agang' && s !== seat;
      if (!hidden) for (const t of m.tiles) visible[vk(t)]++;
      return { type: m.type, kind: hidden ? -1 : m.kind };
    });
    // 名牌上的「听」：和房间里 tenpaiNow 同一个口径（手里 3n+1 张时算）
    const tenpai = s !== seat && p.hand.length % 3 === 1 && tenpaiOf(g, s);
    return { melds, discards: p.discards.map((t) => kindAs(g, t)), flowers: p.flowers.length, tenpai };
  });
  if (g.rob) visible[g.rob.kind]++;
  const claimKind = g.phase === 'claim' && g.discard ? kindAs(g, g.discard.tile) : g.phase === 'robkong' && g.rob ? g.rob.kind : -1;
  return {
    seat, dealer: g.dealer, handSize: g.rules.handSize,
    deKind: g.deKind, flowerKind: g.flowerKind, whiteAs: wa, whiteIsFlower: g.rules.whiteIsFlower !== false,
    hand: me.hand.slice(), pub, visible,
    wallLeft: Math.max(0, g.wall.length - g.rules.reserveTiles),
    taken: 136 - g.wall.length,
    myTurn: g.phase === 'play' && g.turn === seat,
    L: legal(g, seat),
    claimKind,
    roll: hashRoll([...g.dice.d1, ...g.dice.d2, g.dice.openStack, g.deTile, g.dealer, seat]),
  };
}

// ---------- 人设偏好 ----------
export interface StylePref { bias: number; gamble: number }
/** 人设 → 偏好：bias 越大越爱做大，gamble 是每局「来一把大的」的概率 */
export const PERSONA_STYLE: Record<string, StylePref> = {
  稳健老手: { bias: -0.8, gamble: 0.03 },
  冷面高手: { bias: -0.5, gamble: 0.05 },
  话痨阿姨: { bias: 0, gamble: 0.1 },
  激进赌徒: { bias: 0.8, gamble: 0.22 },
};
/** 没有人设（真人托管、掉线代打）：偏稳，不赌 */
export const DEFAULT_STYLE: StylePref = { bias: -0.3, gamble: 0 };
export function styleOf(persona?: string): StylePref {
  return (persona && PERSONA_STYLE[persona]) || DEFAULT_STYLE;
}

// ---------- 参数（模拟调出来的，改这里） ----------
export const AI_PARAMS = {
  /** 能出番的字牌单张先留几巡等对子 */
  keepTurnsFast: 6, keepTurnsBig: 9,
  alphaFast: 0.5, alphaBig: 1.2, // 番价值的权重
  singleVal: 0.5, pairVal: 0.6, // 番牌单张、对子的价值（按番算）
  mu: 0.3, // 有效进张 log2 的权重
  bigThreshold: 1.0, // 做大分数到这个就做大
  gambleBonus: 1.6,
  defendFar: 2.5, defendMid: 1.0, defendNear: 0.25, // 有人听牌时打危险牌的代价（按我还差几张）
  chiBig: -0.8, chiBigFlush: -0.2, pengBig: 0.2, pengFast: 0, chiFast: -0.6,
  drawBonus: 0.35, // 杠完补一张的好处
  ukeSlack: 0, // 求胡打法里比最少还多差几张的候选也算进张；12-12 模拟 0 和 1 一样强，0 快一半
  lamBase: 1, lamLate: 4, // 每差一张的代价 = lamBase + lamLate / (还能摸几轮 + 2)
};

// ---------- 局面上下文 ----------
interface Ctx {
  v: View;
  big: boolean;
  alpha: number;
  lambda: number;
  keepTurns: number;
  xun: number;
  unseen: number[];
  valueKinds: number[];
  suit: number; // 做一色的目标门
  tenpaiOpps: number[];
}
interface State { c: number[]; W: number; melds: PubMeld[] }

const groupsTotal = (v: View) => (v.handSize === 13 ? 4 : 5);

/** 能出番的字牌：中、发、自家门风；去掉当花的（白板或红中）和当得的 */
export function valueKinds(v: View): number[] {
  const sw = seatWind(v.seat, v.dealer);
  // 13 张版白板不当花：没有顶替时白板和中发一样有番；有顶替时白板当得那张，得记在白板格（见 buildView）
  return [RED, GREEN, sw, ...(v.whiteIsFlower === false ? [WHITE] : [])].filter((k) => k !== v.flowerKind && k !== wildSlot(v));
}
/** 视图里得记在哪一格：白板顶替时记在白板格，否则就是得本身 */
const wildSlot = (v: View) => ((v.whiteAs ?? -1) >= 0 ? WHITE : v.deKind);
/** 手里这张牌当哪种牌（13 张版白板当得那张） */
const asV = (v: View, t: number) => { const k = kindOf(t); return k === WHITE && (v.whiteAs ?? -1) >= 0 ? v.whiteAs! : k; };

function handState(v: View): State {
  const c = new Array(KINDS).fill(0);
  let W = 0;
  for (const t of v.hand) { const k = kindOf(t); if (k === v.deKind) W++; else c[asV(v, t)]++; }
  return { c, W, melds: v.pub[v.seat].melds };
}

function meldHu(m: PubMeld): number {
  const h = isTerminalOrHonor(m.kind);
  switch (m.type) {
    case 'chi': return 0;
    case 'peng': return h ? 4 : 2;
    case 'mgang': case 'bgang': return h ? 16 : 8;
    case 'agang': return h ? 32 : 16;
  }
}

/** 番和胡的估值（log2 单位，约等于番数）：番牌刻对、单张留几巡、暗刻和杠的胡数 */
function valueTerm(ctx: Ctx, st: State): number {
  const P = AI_PARAMS;
  let val = 0;
  for (const k of ctx.valueKinds) {
    const pung = st.melds.some((m) => m.kind === k && m.type !== 'chi');
    if (pung || st.c[k] >= 3) val += 1;
    else if (st.c[k] === 2) val += P.pairVal * (ctx.unseen[k] > 0 ? 1 : 0.3);
    else if (st.c[k] === 1 && ctx.xun < ctx.keepTurns && ctx.unseen[k] >= 2) val += P.singleVal;
  }
  // 没番的字牌单张：早点打掉
  for (let k = 27; k < KINDS; k++) if (st.c[k] === 1 && !ctx.valueKinds.includes(k)) val -= 0.12;
  let hu = 0;
  for (const m of st.melds) hu += meldHu(m);
  for (let k = 0; k < KINDS; k++) if (st.c[k] >= 3) hu += isTerminalOrHonor(k) ? 8 : 4;
  return val + Math.log2(1 + hu / 30);
}

interface Plan { kind: PlanKind; fan: number }
function plansFor(ctx: Ctx, st: State): Plan[] {
  const out: Plan[] = [{ kind: 'fast', fan: 0 }];
  if (!st.melds.some((m) => m.type === 'chi')) out.push({ kind: 'pp', fan: 0.3 }); // v2：碰碰胡只加 2 胡
  const s = ctx.suit;
  const known = st.melds.filter((m) => m.kind >= 0);
  if (s >= 0 && known.every((m) => !isSuit(m.kind) || Math.floor(m.kind / 9) === s)) {
    out.push({ kind: 'mix', fan: 1 }); // v2：混一色 1 番
    if (known.every((m) => isSuit(m.kind))) out.push({ kind: 'pure', fan: 3 }); // v2：清一色 3 番
  }
  return out;
}

interface Eval { raw: number; needFast: number }
/** 3m+1 张的手（打完牌、或等别人打牌时）值多少：各打法里最好的那个 */
function evalState(ctx: Ctx, st: State, plans?: Plan[], needs?: number[], ukeFor?: boolean[]): Eval {
  const m = groupsTotal(ctx.v) - st.melds.length;
  const ps = plans ?? plansFor(ctx, st);
  const base = valueTerm(ctx, st);
  let best = -Infinity, needFast = 99;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    const n = needs ? needs[i] : needPlan(st.c, st.W, m, p.kind, ctx.suit);
    if (p.kind === 'fast') needFast = n;
    if (ukeFor && !ukeFor[i]) continue;
    const u = ukeire(st.c, st.W, m, p.kind, ctx.suit, ctx.unseen, wildSlot(ctx.v), ctx.v.flowerKind, n);
    const s = ctx.alpha * (base + p.fan) - ctx.lambda * n + AI_PARAMS.mu * Math.log2(1 + u);
    if (s > best) best = s;
  }
  return { raw: best, needFast };
}

/** 打这张牌危险不危险（只看公开的：谁听了、他打过什么、这张见过几张） */
export function danger(v: View, k: number): number {
  let tot = 0;
  const anyDiscarded = v.pub.some((p) => p.discards.includes(k));
  for (let o = 0; o < 4; o++) {
    const p = v.pub[o];
    if (o === v.seat || !p.tenpai) continue;
    if (p.discards.includes(k)) { tot += 0.1; continue; }
    const vis = v.visible[k];
    let d: number;
    if (k >= 27) d = vis >= 3 ? 0.08 : vis === 2 ? 0.4 : 0.75;
    else {
      const r = k % 9;
      d = r === 0 || r === 8 ? 0.6 : r === 1 || r === 7 ? 0.8 : 1;
      if ((r >= 3 && p.discards.includes(k - 3)) || (r <= 5 && p.discards.includes(k + 3))) d *= 0.6;
      if (vis >= 3) d *= 0.7;
    }
    if (anyDiscarded) d *= 0.75;
    tot += d;
  }
  return tot;
}

function makeCtx(v: View, pref: StylePref): Ctx {
  const P = AI_PARAMS;
  const unseen = v.visible.map((n) => Math.max(0, 4 - n));
  const st = handState(v);
  const vk = valueKinds({ ...v });
  // 牌型特征
  const suitCnt = [0, 0, 0];
  let honors = 0;
  for (let k = 0; k < KINDS; k++) {
    if (isSuit(k)) suitCnt[Math.floor(k / 9)] += st.c[k];
    else honors += st.c[k];
  }
  for (const m of st.melds) {
    if (m.kind < 0) continue;
    if (isSuit(m.kind)) suitCnt[Math.floor(m.kind / 9)] += 3;
    else honors += 3;
  }
  let suit = 0;
  for (let s = 1; s < 3; s++) if (suitCnt[s] > suitCnt[suit]) suit = s;
  const offSuit = suitCnt[0] + suitCnt[1] + suitCnt[2] - suitCnt[suit];
  const meldsOk = st.melds.every((m) => m.kind < 0 || !isSuit(m.kind) || Math.floor(m.kind / 9) === suit);
  const flushy = meldsOk && offSuit <= (v.handSize === 13 ? 3 : 4);
  let vpairs = 0;
  for (const k of vk) if (st.c[k] >= 2 || st.melds.some((m) => m.kind === k && m.type !== 'chi')) vpairs++;
  let pairs = 0;
  for (let k = 0; k < KINDS; k++) if (st.c[k] >= 2) pairs++;
  pairs += st.melds.filter((m) => m.type !== 'chi').length;
  const ppish = !st.melds.some((m) => m.type === 'chi') && pairs >= (v.handSize === 13 ? 4 : 5);
  const tenpaiOpps = [0, 1, 2, 3].filter((o) => o !== v.seat && v.pub[o].tenpai);
  const t = v.wallLeft / 4;
  const m = groupsTotal(v) - st.melds.length;
  const nowNeed = needPlan(st.c, st.W, m, 'fast', suit);
  const gamble = v.roll < pref.gamble;
  let score = pref.bias + vpairs * 0.9 + (flushy ? 1.2 : 0) + (flushy && honors >= 3 ? 0.3 : 0) + (ppish ? 1 : 0)
    - 1.2 * tenpaiOpps.length - (t < 6 ? 1 : 0) + (gamble ? P.gambleBonus : 0);
  if (nowNeed <= 2 && vpairs === 0 && !flushy) score -= 0.8;
  const big = score >= P.bigThreshold;
  return {
    v, big,
    alpha: big ? P.alphaBig : P.alphaFast,
    lambda: P.lamBase + P.lamLate / (t + 2),
    keepTurns: big ? P.keepTurnsBig : P.keepTurnsFast,
    xun: Math.floor(Math.max(0, v.taken - (4 * v.handSize + 2)) / 4),
    unseen, valueKinds: vk, suit, tenpaiOpps,
  };
}

const minus = (c: number[], k: number, n: number) => { const r = c.slice(); r[k] -= n; return r; };

interface DiscardPick { k: number; raw: number; score: number; needFast: number }
/** 3m+2 张时挑打哪张：各打法差几张 + 进张 + 番价值，再减危险 */
function pickDiscard(ctx: Ctx, st: State, kinds: number[]): DiscardPick[] {
  const plans = plansFor(ctx, st);
  const m = groupsTotal(ctx.v) - st.melds.length;
  const cand = kinds.map((k) => {
    const c = minus(st.c, k, 1);
    return { k, c, needs: plans.map((p) => needPlan(c, st.W, m, p.kind, ctx.suit)) };
  });
  // 只给每种打法里差得最少（求胡再放宽 1 张）的候选算进张，省时间
  const minN = plans.map((_, i) => Math.min(...cand.map((x) => x.needs[i])));
  const fastMin = minN[0];
  let bestFastNeed = 99;
  const out: DiscardPick[] = cand.map((x) => {
    const ukeFor = plans.map((p, i) => x.needs[i] <= minN[i] + (p.kind === 'fast' ? AI_PARAMS.ukeSlack : 0) && x.needs[i] <= fastMin + 3);
    const e = evalState(ctx, { c: x.c, W: st.W, melds: st.melds }, plans, x.needs, ukeFor);
    bestFastNeed = Math.min(bestFastNeed, e.needFast);
    return { k: x.k, raw: e.raw, score: e.raw, needFast: e.needFast };
  });
  if (ctx.tenpaiOpps.length) {
    const P = AI_PARAMS;
    const w = bestFastNeed >= 3 ? P.defendFar : bestFastNeed === 2 ? P.defendMid : P.defendNear;
    for (const o of out) o.score -= w * danger(ctx.v, o.k);
  }
  return out;
}

function bestOf(ps: DiscardPick[]): DiscardPick {
  let b = ps[0];
  for (const p of ps) if (p.score > b.score + 1e-9 || (Math.abs(p.score - b.score) <= 1e-9 && p.k < b.k)) b = p;
  return b;
}

function discardKinds(v: View, banKind = -1): number[] {
  const ks = new Set<number>();
  for (const t of v.L.discard.length ? v.L.discard : v.hand) {
    const k = asV(v, t);
    if (kindOf(t) !== v.deKind && k !== banKind) ks.add(k);
  }
  return [...ks].sort((a, b) => a - b);
}

export interface Thought { action: Action | null; big: boolean }

/** 只看 View 做决定 */
export function think(v: View, pref: StylePref = DEFAULT_STYLE): Thought {
  const L = v.L;
  const P = AI_PARAMS;
  if (v.myTurn) {
    if (L.hu) return { action: { type: 'hu' }, big: false };
    const ctx = makeCtx(v, pref);
    const st = handState(v);
    const kinds = discardKinds(v);
    let pick: DiscardPick | null = null;
    if (kinds.length) pick = bestOf(pickDiscard(ctx, st, kinds));
    // 杠：暗杠、补杠，和最好的出牌比
    let gangK = -1, gangS = -Infinity;
    for (const k of L.gangs) {
      let s: number;
      if (st.c[k] === 4) {
        const melds = [...st.melds, { type: 'agang' as MeldType, kind: k }];
        s = evalState(ctx, { c: minus(st.c, k, 4), W: st.W, melds }).raw + P.drawBonus;
      } else {
        const melds = st.melds.map((m) => (m.kind === k && m.type === 'peng' ? { type: 'bgang' as MeldType, kind: k } : m));
        s = evalState(ctx, { c: minus(st.c, k, 1), W: st.W, melds }).raw + P.drawBonus - (ctx.tenpaiOpps.length ? 0.3 : 0);
      }
      if (s > gangS) { gangS = s; gangK = k; }
    }
    if (gangK >= 0 && (!pick || gangS >= pick.raw)) return { action: { type: 'gang', kind: gangK }, big: ctx.big };
    if (pick) {
      const tile = (L.discard.length ? L.discard : v.hand).find((t) => kindOf(t) !== v.deKind && asV(v, t) === pick!.k)!;
      return { action: { type: 'discard', tile }, big: ctx.big };
    }
    // 能打的全是得：只好打得
    return { action: { type: 'discard', tile: L.discard[0] ?? v.hand[0] }, big: ctx.big };
  }
  if (L.claim && !L.responded) {
    const o = L.claim;
    if (o.hu) return { action: { type: 'hu' }, big: false };
    const k = v.claimKind;
    const ctx = makeCtx(v, pref);
    const st = handState(v);
    const pass = evalState(ctx, st).raw;
    let best: Action = { type: 'pass' };
    let bestS = pass;
    const tryMeld = (a: Action, c: number[], meld: PubMeld, ban: number, bias: number) => {
      const s2: State = { c, W: st.W, melds: [...st.melds, meld] };
      let s: number;
      if (meld.type === 'mgang') s = evalState(ctx, s2).raw + P.drawBonus;
      else {
        const ks = [...new Set(c.flatMap((n, kk) => (n > 0 && kk !== ban ? [kk] : [])))];
        if (!ks.length) return;
        s = bestOf(pickDiscard(ctx, s2, ks)).raw;
      }
      s += bias;
      if (s > bestS + 1e-9) { bestS = s; best = a; }
    };
    if (o.peng) {
      const isValue = ctx.valueKinds.includes(k);
      tryMeld({ type: 'peng' }, minus(st.c, k, 2), { type: 'peng', kind: k }, -1, (ctx.big ? P.pengBig : P.pengFast) + (isValue ? 0.3 : 0));
    }
    if (o.gang) tryMeld({ type: 'gang', kind: k }, minus(st.c, k, 3), { type: 'mgang', kind: k }, -1, 0);
    for (const pair of o.chi) {
      const ks = pair.map((t) => asV(v, t));
      let c = minus(st.c, ks[0], 1);
      c = minus(c, ks[1], 1);
      const lo = Math.min(k, ...ks);
      const inFlush = Math.floor(lo / 9) === ctx.suit;
      const bias = ctx.big ? (inFlush ? P.chiBigFlush : P.chiBig) : P.chiFast;
      tryMeld({ type: 'chi', tiles: pair }, c, { type: 'chi', kind: lo }, k, bias);
    }
    return { action: best, big: ctx.big };
  }
  return { action: null, big: false };
}

/** 房间、托管调用的入口；persona 是电脑的人设（真人托管不传） */
export function decide(g: Game, seat: number, persona?: string): Action | null {
  return think(buildView(g, seat), styleOf(persona)).action;
}

/** 被动托管（系统替真人托管：出牌超时、掉线、离桌；老大 12-14）：胡必须本人点，所以只出牌——
 *  不自摸、不暗杠补杠，吃碰杠胡、抢杠胡一律过。出哪张照电脑的挑法，挑的不是合法的出牌就打刚摸的（不行再打最后一张能打的） */
export function decidePassive(g: Game, seat: number, persona?: string): Action | null {
  if (g.phase === 'claim' || g.phase === 'robkong') return g.claims[seat] && !g.responses[seat] ? { type: 'pass' } : null;
  if (g.phase !== 'play' || g.turn !== seat) return null;
  const L = legal(g, seat);
  if (!L.discard.length) return null;
  const a = decide(g, seat, persona);
  if (a?.type === 'discard' && L.discard.includes(a.tile)) return a;
  return { type: 'discard', tile: L.discard.includes(g.drawn) ? g.drawn : L.discard[L.discard.length - 1] };
}

/** 老接口：挑一张打（只在轮到自己时有意义） */
export function chooseDiscard(g: Game, seat: number, persona?: string): number {
  const a = decide(g, seat, persona);
  if (a && a.type === 'discard') return a.tile;
  const L = legal(g, seat);
  return L.discard[0];
}

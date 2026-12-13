// 斗地主状态机（DDZ.md 第 1、2 节）：发牌 → 叫地主 → 出牌 → 结算。纯函数式数据，存档就是这个对象。
import { deckSize, rankOf } from './cards';
import { bombMult, playAs, type Combo, type ComboType } from './combo';
import type { DdzRules } from './rules';

export interface Trick { seat: number; cards: number[]; combo: Combo }
export type DdzAction =
  | { type: 'bid'; v: number } // 叫分：0 不叫，1–maxBid；抢地主：1 叫/抢，0 不叫/不抢
  | { type: 'play'; cards: number[] }
  | { type: 'pass' };

export interface DdzEvent {
  n: number;
  type: 'deal' | 'bid' | 'call' | 'rob' | 'landlord' | 'play' | 'pass' | 'redeal' | 'forced' | 'over' | 'newRound';
  seat: number;
  v?: number;
  cards?: number[];
  combo?: ComboType;
  bomb?: boolean;
}

export interface DdzResult {
  landlordWon: boolean;
  /** 最先出完的人 */
  winSeat: number;
  spring: boolean;
  antiSpring: boolean;
  bombs: number;
  bidMult: number;
  mult: number;
  capped: boolean;
  money: number[];
  /** 结算时各家剩的牌（全公开） */
  hands: number[][];
}

export interface BidState {
  stage: 'call' | 'rob';
  /** 还要问谁（按顺序） */
  queue: number[];
  /** 叫分：当前最高分和谁叫的 */
  best: number;
  bestSeat: number;
  /** 每家最后一次表态：null 还没说；叫分是分数（0 不叫）；抢地主 1 叫/抢、0 不叫/不抢 */
  said: (number | null)[];
  /** 抢地主：谁叫的地主、抢了几次、叫的人最后还能不能再抢一次 */
  caller: number;
  robs: number;
  callerFinal: boolean;
}

export interface DdzGame {
  rules: DdzRules;
  phase: 'bid' | 'play' | 'over';
  seq: number;
  /** 这局第一个叫地主的人 */
  first: number;
  hands: number[][];
  bottom: number[];
  bid: BidState;
  landlord: number;
  turn: number;
  /** 当前要压的那一手；null = 轮到的人自由出牌 */
  lead: Trick | null;
  passes: number;
  /** 这一轮每家出的牌（桌面显示）；'pass' = 不要 */
  round: (Trick | 'pass' | null)[];
  /** 每家出过几手（算春天） */
  playsBy: number[];
  /** 打出过的所有牌（公开信息，记牌用） */
  played: number[];
  bombs: number;
  /** 打出的炸弹累计乘了几倍（经典每个 ×2；四人按张数，DDZ.md 2.5） */
  bombX: number;
  bidMult: number;
  redeals: number;
  events: DdzEvent[];
  evN: number;
  result: DdzResult | null;
}

const N = (g: DdzGame) => g.rules.players;
const next = (g: DdzGame, s: number) => (s + 1) % N(g);

function shuffled(n: number, rnd: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function ev(g: DdzGame, e: Omit<DdzEvent, 'n'>) {
  g.events.push({ n: g.evN++, ...e });
  if (g.events.length > 40) g.events.shift();
}

function freshBid(g: DdzGame): BidState {
  const q: number[] = [];
  for (let i = 0; i < N(g); i++) q.push((g.first + i) % N(g));
  return { stage: 'call', queue: q, best: 0, bestSeat: -1, said: new Array(N(g)).fill(null), caller: -1, robs: 0, callerFinal: false };
}

function deal(g: DdzGame, rnd: () => number, deck?: number[]) {
  const R = g.rules;
  const cards = deck ?? shuffled(deckSize(R.decks), rnd);
  if (cards.length !== R.players * R.handSize + R.bottom) throw new Error('deck size');
  g.hands = [];
  for (let s = 0; s < R.players; s++) g.hands.push(cards.slice(s * R.handSize, (s + 1) * R.handSize));
  g.bottom = cards.slice(R.players * R.handSize);
  g.bid = freshBid(g);
  g.turn = g.first;
  g.phase = 'bid';
  ev(g, { type: 'deal', seat: g.first });
}

/** 开一局。first = 第一个叫地主的人；deck 给定就按它发（测试用，前 players×handSize 张依次发给各家，剩下是底牌） */
export function newGame(rules: DdzRules, first: number, rnd: () => number, deck?: number[]): DdzGame {
  const g: DdzGame = {
    rules, phase: 'bid', seq: 0, first, hands: [], bottom: [], bid: null as unknown as BidState,
    landlord: -1, turn: first, lead: null, passes: 0, round: new Array(rules.players).fill(null),
    playsBy: new Array(rules.players).fill(0), played: [], bombs: 0, bombX: 1, bidMult: 1, redeals: 0,
    events: [], evN: 0, result: null,
  };
  deal(g, rnd, deck);
  return g;
}

/** 现在在等谁 */
export function waitingOn(g: DdzGame): number[] {
  return g.phase === 'over' ? [] : [g.turn];
}

/** 叫分阶段这个人能叫哪些（0 = 不叫） */
export function bidOptions(g: DdzGame, s: number): number[] {
  if (g.phase !== 'bid' || g.turn !== s) return [];
  if (g.rules.bidMode === 'rob') return [0, 1];
  const out = [0];
  for (let v = g.bid.best + 1; v <= g.rules.maxBid; v++) out.push(v);
  return out;
}

/** 轮到 s 出牌时能不能不要 */
export const canPass = (g: DdzGame, s: number) => g.phase === 'play' && g.turn === s && !!g.lead && g.lead.seat !== s;

function becomeLandlord(g: DdzGame, s: number, mult: number) {
  g.landlord = s;
  g.bidMult = mult;
  g.hands[s].push(...g.bottom);
  g.phase = 'play';
  g.turn = s;
  g.lead = null;
  g.passes = 0;
  ev(g, { type: 'landlord', seat: s, v: mult, cards: g.bottom.slice() });
}

function redeal(g: DdzGame, rnd: () => number) {
  g.redeals++;
  const R = g.rules;
  // 连着几次都没人叫：不再重发，这一副的首叫直接当地主（按 1 分算）
  if (R.redealLimit > 0 && g.redeals >= R.redealLimit) {
    ev(g, { type: 'forced', seat: g.first, v: g.redeals });
    becomeLandlord(g, g.first, 1);
    return;
  }
  ev(g, { type: 'redeal', seat: g.first });
  g.first = next(g, g.first);
  deal(g, rnd);
}

function stepBid(g: DdzGame, s: number, v: number, rnd: () => number): string | null {
  const B = g.bid, R = g.rules;
  if (!bidOptions(g, s).includes(v)) return 'badBid';
  B.queue.shift();
  B.said[s] = v;
  if (R.bidMode === 'score') {
    ev(g, { type: 'bid', seat: s, v });
    if (v > 0) { B.best = v; B.bestSeat = s; }
    if (v === R.maxBid) { becomeLandlord(g, s, v); return null; }
  } else if (B.stage === 'call') {
    ev(g, { type: 'call', seat: s, v });
    if (v) {
      B.caller = s; B.bestSeat = s; B.stage = 'rob';
      // 不叫的人不能再抢；后面还没表态的可以抢
    }
  } else {
    ev(g, { type: 'rob', seat: s, v });
    if (v) { B.robs++; B.bestSeat = s; }
  }
  // 抢地主：一圈问完、有人抢过，叫地主的人还有最后一次抢的机会
  if (!B.queue.length && R.callerReRob && R.bidMode === 'rob' && B.stage === 'rob' && B.robs > 0 && !B.callerFinal && B.bestSeat !== B.caller) {
    B.callerFinal = true;
    B.queue.push(B.caller);
  }
  if (B.queue.length) { g.turn = B.queue[0]; return null; }
  // 一圈完了
  if (R.bidMode === 'score') {
    if (B.best > 0) becomeLandlord(g, B.bestSeat, B.best);
    else redeal(g, rnd);
  } else {
    if (B.caller < 0) redeal(g, rnd);
    else becomeLandlord(g, B.bestSeat, R.robStep === 'add' ? 1 + B.robs : 2 ** B.robs);
  }
  return null;
}

/** 走一步。返回错误代码，null = 成功。rnd 只在重发牌时用 */
export function act(g: DdzGame, s: number, a: DdzAction, rnd: () => number = Math.random): string | null {
  if (g.phase === 'over') return 'over';
  if (g.turn !== s) return 'notYourTurn';
  if (g.phase === 'bid') {
    if (a.type !== 'bid') return 'bidding';
    const err = stepBid(g, s, a.v, rnd);
    if (!err) g.seq++;
    return err;
  }
  if (a.type === 'bid') return 'notBidding';
  if (a.type === 'pass') {
    if (!canPass(g, s)) return 'mustPlay';
    g.passes++;
    g.round[s] = 'pass';
    ev(g, { type: 'pass', seat: s });
    const nx = next(g, s);
    if (g.passes >= N(g) - 1) {
      // 都不要：最后出牌的人重新自由出牌
      const lead = g.lead!.seat;
      g.lead = null;
      g.passes = 0;
      g.round = new Array(N(g)).fill(null);
      g.turn = lead;
      ev(g, { type: 'newRound', seat: lead });
    } else g.turn = nx;
    g.seq++;
    return null;
  }
  // 出牌
  const cards = a.cards;
  if (!Array.isArray(cards) || !cards.length) return 'noCards';
  const hand = g.hands[s];
  const set = new Set(cards);
  if (set.size !== cards.length || cards.some((c) => !hand.includes(c))) return 'notInHand';
  const prev = g.lead && g.lead.seat !== s ? g.lead.combo : null;
  const combo = playAs(cards, prev, g.rules);
  if (!combo) return prev ? 'cantBeat' : 'badCombo';
  g.hands[s] = hand.filter((c) => !set.has(c));
  const trick: Trick = { seat: s, cards: cards.slice(), combo };
  if (!g.lead) g.round = new Array(N(g)).fill(null);
  g.lead = trick;
  g.passes = 0;
  g.round[s] = trick;
  g.playsBy[s]++;
  g.played.push(...cards);
  if (combo.power) { g.bombs++; g.bombX *= bombMult(combo, g.rules); }
  ev(g, { type: 'play', seat: s, cards: cards.slice(), combo: combo.type, bomb: combo.power > 0 });
  g.seq++;
  if (!g.hands[s].length) { finish(g, s); return null; }
  g.turn = next(g, s);
  return null;
}

function finish(g: DdzGame, s: number) {
  const R = g.rules;
  const landlordWon = s === g.landlord;
  const farmers = Array.from({ length: R.players }, (_, i) => i).filter((i) => i !== g.landlord);
  const spring = R.spring && landlordWon && farmers.every((f) => g.playsBy[f] === 0);
  const antiSpring = R.spring && !landlordWon && g.playsBy[g.landlord] === 1;
  let mult = g.bidMult * g.bombX * (spring || antiSpring ? 2 : 1);
  let capped = false;
  if (R.capMult > 0 && mult > R.capMult) { mult = R.capMult; capped = true; }
  const unit = R.base * mult;
  const money = new Array(R.players).fill(0);
  for (const f of farmers) {
    money[f] = landlordWon ? -unit : unit;
    money[g.landlord] -= money[f];
  }
  g.phase = 'over';
  g.result = { landlordWon, winSeat: s, spring, antiSpring, bombs: g.bombs, bidMult: g.bidMult, mult, capped, money, hands: g.hands.map((h) => h.slice()) };
  ev(g, { type: 'over', seat: s, v: mult });
}

/** 当前倍数（叫分 × 2^炸弹，春天结算时再算）；开了封顶就按封顶显示，和结算一致 */
export const currentMult = (g: DdzGame) => {
  const m = g.bidMult * g.bombX;
  return g.rules.capMult > 0 ? Math.min(m, g.rules.capMult) : m;
};

/** 牌数守恒检查：手牌 + 打出 + (还没给地主的底牌) = 整副，没有重复（测试用） */
export function conserved(g: DdzGame): boolean {
  const all = [...g.hands.flat(), ...g.played, ...(g.landlord < 0 ? g.bottom : [])];
  return all.length === deckSize(g.rules.decks) && new Set(all).size === all.length && all.every((x) => x >= 0 && x < deckSize(g.rules.decks));
}

export { rankOf };

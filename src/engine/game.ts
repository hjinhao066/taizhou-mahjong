// 一局牌的状态机：发牌、补花、翻得、摸打、吃碰杠胡、抢杠、流局、结算
import { DEFAULT_RULES, type RuleConfig } from './config';
import { canHuCounts, type Group } from './hu';
import { scoreLoser, scoreManguan, scoreWinner, type MeldType, type Score } from './score';
import { settle, type Transfer } from './settle';
import { KINDS, RED, WHITE, isSuit, kindOf, seatWind, shuffle } from './tiles';

export interface Meld { type: MeldType; kind: number; tiles: number[]; from: number; claimed: number }
export interface PState {
  hand: number[]; melds: Meld[]; flowers: number[]; discards: number[];
  /** 过胡不胡：到自己下次摸牌前不能胡 */
  noHu: boolean;
  /** 过碰不碰：到自己下次摸牌前不能再碰这些牌 */
  noPeng: number[];
  /** 叫吃不打：刚吃进的那种牌这一手不能打 */
  chiBan: number;
}
export interface ClaimOpt { hu: boolean; peng: boolean; gang: boolean; chi: number[][] }
export type Action =
  | { type: 'discard'; tile: number }
  | { type: 'hu' }
  | { type: 'gang'; kind: number }
  | { type: 'peng' }
  | { type: 'chi'; tiles: number[] }
  | { type: 'pass' };
export type Phase = 'play' | 'claim' | 'robkong' | 'over';
export type WinHow = 'zimo' | 'discard' | 'rob' | 'manguan';

/** 结算页按组摆胡家的牌：tiles 是真实牌号，wild 标出哪几张是得、当哪种牌（as 等于得本身就是得还原） */
export interface ResultGroup { kind: 'chi' | 'pung' | 'pair'; tiles: number[]; wild: { idx: number; as: number }[] }
export interface PlayerResult {
  score: Score; hand: number[]; melds: Meld[]; flowers: number[];
  /** 胡家手里的牌按算分用的拆法分组（亮出的组在 melds 里） */
  groups?: ResultGroup[];
}

/** 拆法里的每个位置换成手里真实的牌；胡的那张放在算分时它落的位置 */
function groupTiles(hand: number[], deKind: number, groups: Group[], winAt: [number, number] | undefined, winTile: number, asK: (t: number) => number = kindOf): ResultGroup[] | undefined {
  const pool = hand.slice();
  const take = (pred: (t: number) => boolean) => { const i = pool.findIndex(pred); return i < 0 ? -1 : pool.splice(i, 1)[0]; };
  const out: ResultGroup[] = groups.map((g) => ({ kind: g.t === 'chow' ? 'chi' : g.t, tiles: g.slots.map(() => -1), wild: [] }));
  if (winAt && winAt[1] >= 0 && winTile >= 0 && pool.includes(winTile)) {
    pool.splice(pool.indexOf(winTile), 1);
    out[winAt[0]].tiles[winAt[1]] = winTile;
  }
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    for (let si = 0; si < g.slots.length; si++) {
      if (out[gi].tiles[si] < 0) {
        out[gi].tiles[si] = g.wild[si] ? take((t) => kindOf(t) === deKind) : take((t) => asK(t) === g.slots[si] && kindOf(t) !== deKind);
      }
      if (g.wild[si]) out[gi].wild.push({ idx: si, as: g.slots[si] });
    }
  }
  // 对不上（不该发生）就不给，界面按原来的摆法
  return pool.length || out.some((x) => x.tiles.includes(-1)) ? undefined : out;
}
export interface HandResult {
  type: 'win' | 'draw';
  winner: number | null; how: WinHow | null; from: number | null; winTile: number;
  players: PlayerResult[] | null;
  transfers: Transfer[]; money: number[];
  nextDealer: number;
}
export interface GameEvent { type: string; seat: number; tile?: number; kind?: number; /** 本局第几个事件（界面据此判断哪些是新的） */ n?: number }

export interface Game {
  rules: RuleConfig;
  dealer: number;
  wall: number[]; // 头是 0，尾是末尾
  deKind: number; deTile: number; flowerKind: number;
  /** 13 张版白板当哪种牌（得原来那张，RULES.md 6）；-1 = 没有顶替（16 张版、无赖子、得是白板）。旧存档没有这个字段 */
  whiteAs: number;
  p: PState[];
  turn: number;
  phase: Phase;
  seq: number;
  drawn: number;
  afterKong: boolean;
  lastTile: boolean;
  firstTurn: boolean;
  discard: { tile: number; seat: number } | null;
  claims: (ClaimOpt | null)[];
  responses: (Action | null)[];
  /** 这一轮回应里系统替真人过的（被动托管、超时；不是本人选的）：不记过胡不胡、过碰不碰（老大 12-14） */
  sysPass?: boolean[];
  rob: { seat: number; tile: number; kind: number } | null;
  result: HandResult | null;
  events: GameEvent[];
  /** 掷骰开口：庄家掷 dice，数到 countSeat，那家再掷 dice2，在他门前数 dice 和 + dice2 和 墩开口 */
  dice: { d1: number[]; countSeat: number; d2: number[]; openStack: number };
  /** 从牌墙头、尾各拿走了几张（画牌墙用） */
  headTaken: number; tailTaken: number;
}

const next = (s: number) => (s + 1) % 4;
function ev(g: Game, e: GameEvent) {
  e.n = (g.events.at(-1)?.n ?? 0) + 1;
  g.events.push(e);
  if (g.events.length > 12) g.events.splice(0, g.events.length - 12);
}

export function newGame(dealer: number, rnd: () => number, rules: RuleConfig = DEFAULT_RULES, presetWall?: number[]): Game {
  const wall = presetWall ? presetWall.slice() : shuffle(Array.from({ length: 136 }, (_, i) => i), rnd);
  const g: Game = {
    rules, dealer, wall, deKind: -1, deTile: -1, flowerKind: rules.whiteIsFlower === false ? -1 : WHITE, whiteAs: -1,
    p: [0, 1, 2, 3].map(() => ({ hand: [], melds: [], flowers: [], discards: [], noHu: false, noPeng: [], chiBan: -1 })),
    turn: dealer, phase: 'play', seq: 0, drawn: -1, afterKong: false, lastTile: false, firstTurn: true,
    discard: null, claims: [null, null, null, null], responses: [null, null, null, null], rob: null, result: null, events: [],
    dice: rollDice(dealer, rnd), headTaken: 0, tailTaken: 0,
  };
  // 发牌：每次 4 张，16 张版抓 4 轮、13 张版抓 3 轮
  const rounds = Math.floor(rules.handSize / 4);
  const extra = rules.handSize - rounds * 4; // 16 张版 0，13 张版 1
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < 4; i++) {
      const s = (dealer + i) % 4;
      for (let k = 0; k < 4; k++) g.p[s].hand.push(headDraw(g));
    }
  }
  // 跳牌：庄家隔一墩抓上面那张；13 张版再拿下一墩上面那张（RULES.md 6）
  for (let j = 0; j <= extra; j++) {
    g.p[dealer].hand.push(g.wall.splice(2 + j, 1)[0]);
    g.headTaken++;
  }
  // 13 张版：另外三家按逆时针各再拿 1 张
  for (let i = 1; i < 4; i++) for (let k = 0; k < extra; k++) g.p[(dealer + i) % 4].hand.push(headDraw(g));
  // 翻得（无赖子版不翻：没有得，白板固定当花，RULES.md 7）
  if (rules.wilds !== false) { // 旧存档的规则没有这个字段，当「有」
    g.deTile = tailDraw(g);
    g.deKind = kindOf(g.deTile);
    if (rules.whiteIsFlower !== false) g.flowerKind = g.deKind === WHITE ? RED : WHITE; // 13 张版没有花
    g.whiteAs = whiteAsFor(rules, g.deKind);
  }
  // 起手补花：东南西北依次
  let dealerLast = -1; // 庄家最后补进的那张（起手补花后自摸，按它算胡法，dir1 P0-02）
  for (let i = 0; i < 4 && g.phase !== 'over'; i++) {
    const s = (dealer + i) % 4;
    const pl = g.p[s];
    for (;;) {
      const fl = pl.hand.filter((t) => kindOf(t) === g.flowerKind);
      if (!fl.length) break;
      pl.hand = pl.hand.filter((t) => kindOf(t) !== g.flowerKind);
      for (const t of fl) {
        pl.flowers.push(t);
        ev(g, { type: 'flower', seat: s, tile: t });
        if (g.wall.length <= rules.reserveTiles) { endDraw(g); return g; }
        const d = tailDraw(g);
        pl.hand.push(d);
        if (s === dealer) dealerLast = d;
      }
    }
    if (pl.flowers.length >= 4) { win(g, s, -1, 'manguan'); return g; }
  }
  g.drawn = dealerLast >= 0 && g.p[dealer].hand.includes(dealerLast) ? dealerLast : -1;
  return g;
}

// ---------- 工具 ----------
function headDraw(g: Game): number { g.headTaken++; return g.wall.shift()!; }
function tailDraw(g: Game): number { g.tailTaken++; return g.wall.pop()!; }
const die = (rnd: () => number) => 1 + Math.floor(rnd() * 6);
/** RULES 第 2 节：庄家掷骰 N，从庄家数到第 N 家；那家再掷 S，在他门前数 N+S 墩开口 */
export function rollDice(dealer: number, rnd: () => number) {
  const d1 = [die(rnd), die(rnd)];
  const n = d1[0] + d1[1];
  const countSeat = (dealer + n - 1) % 4;
  const d2 = [die(rnd), die(rnd)];
  return { d1, countSeat, d2, openStack: n + d2[0] + d2[1] };
}
const isWildTile = (g: Game, t: number) => kindOf(t) === g.deKind;
/** 13 张版白板顶替得原来那张牌（RULES.md 6，v2）：白板当哪种牌；16 张版、无赖子、得正好是白板都是 -1 */
export function whiteAsFor(rules: RuleConfig, deKind: number): number {
  return rules.whiteIsFlower === false && rules.wilds !== false && deKind >= 0 && deKind !== WHITE ? deKind : -1;
}
/** 这张牌当哪种牌用：13 张版的白板当得原来那张，其余按牌面（得是不是得照样按牌面认） */
export function kindAs(g: Pick<Game, 'whiteAs'>, t: number): number {
  const k = kindOf(t);
  return k === WHITE && (g.whiteAs ?? -1) >= 0 ? g.whiteAs : k;
}
/** 手里能当 kind 用的真牌（不含得）有几张：13 张版白板算它顶替的那种 */
function realCount(g: Game, seat: number, kind: number): number {
  return g.p[seat].hand.filter((t) => !isWildTile(g, t) && kindAs(g, t) === kind).length;
}
function handCounts(g: Game, seat: number): { c: number[]; w: number } {
  const c = new Array(KINDS).fill(0);
  let w = 0;
  for (const t of g.p[seat].hand) {
    if (isWildTile(g, t)) w++;
    else c[kindAs(g, t)]++;
  }
  return { c, w };
}
export function canHuWith(g: Game, seat: number, extraKind: number | null): boolean {
  const { c, w } = handCounts(g, seat);
  if (extraKind !== null) c[extraKind]++;
  return canHuCounts(c, w);
}
/** 听牌：再来任何一种牌（花牌那种除外）就能胡。手牌只数一遍，每种候选加一、判、减回 */
export function isTenpai(g: Game, seat: number): boolean {
  const { c, w } = handCounts(g, seat);
  for (let k = 0; k < KINDS; k++) {
    if (k === g.flowerKind || (k === WHITE && (g.whiteAs ?? -1) >= 0)) continue; // 白板顶替时没有「当白板用」的牌
    c[k]++;
    const ok = canHuCounts(c, w);
    c[k]--;
    if (ok) return true;
  }
  return false;
}
function removeTiles(arr: number[], tiles: number[]) {
  for (const t of tiles) {
    const i = arr.indexOf(t);
    if (i >= 0) arr.splice(i, 1);
  }
}
function takeReal(g: Game, seat: number, kind: number, n: number): number[] {
  const got = g.p[seat].hand.filter((t) => !isWildTile(g, t) && kindAs(g, t) === kind).slice(0, n);
  removeTiles(g.p[seat].hand, got);
  return got;
}

// ---------- 合法动作 ----------
export interface Legal {
  discard: number[]; hu: boolean; gangs: number[];
  claim: ClaimOpt | null; responded: boolean;
}
export function legal(g: Game, seat: number): Legal {
  const L: Legal = { discard: [], hu: false, gangs: [], claim: null, responded: false };
  if (g.phase === 'play' && g.turn === seat) {
    const pl = g.p[seat];
    let ds = pl.hand.filter((t) => kindAs(g, t) !== pl.chiBan);
    if (!ds.length) ds = pl.hand.slice();
    // 得（赖子）默认不能打；能打的牌全是得时才放行（RULES.md 1）
    if (!g.rules.canDiscardWild && g.deKind >= 0) { const nw = ds.filter((t) => kindOf(t) !== g.deKind); if (nw.length) ds = nw; }
    L.discard = ds;
    L.hu = (g.drawn >= 0 || g.firstTurn) && canHuWith(g, seat, null);
    if (g.wall.length > g.rules.reserveTiles) {
      const { c } = handCounts(g, seat);
      for (let k = 0; k < KINDS; k++) if (c[k] === 4) L.gangs.push(k);
      // 补杠是碰了以后摸到第四张：刚碰完、吃完还没摸牌就不能补（dir1 P1-06）
      if (g.drawn >= 0) for (const m of pl.melds) if (m.type === 'peng' && c[m.kind] >= 1) L.gangs.push(m.kind);
    }
  } else if ((g.phase === 'claim' || g.phase === 'robkong') && g.claims[seat]) {
    L.claim = g.claims[seat];
    L.responded = g.responses[seat] !== null;
  }
  return L;
}

/** 当前在等谁（出牌的人，或还没回应的吃碰杠胡的人） */
export function waitingOn(g: Game): number[] {
  if (g.phase === 'play') return [g.turn];
  if (g.phase === 'claim' || g.phase === 'robkong') return [0, 1, 2, 3].filter((s) => g.claims[s] && !g.responses[s]);
  return [];
}

// ---------- 动作 ----------
export function act(g: Game, seat: number, a: Action): string | null {
  if (g.phase === 'over') return 'handOver';
  if (g.phase === 'play') {
    if (seat !== g.turn) return 'notYourTurn';
    switch (a.type) {
      case 'discard': return doDiscard(g, seat, a.tile);
      case 'hu': {
        if (!legal(g, seat).hu) return 'cantHu';
        win(g, seat, g.drawn, 'zimo');
        return null;
      }
      case 'gang': return doSelfGang(g, seat, a.kind);
      default: return 'playOnly';
    }
  }
  // 吃碰杠胡的回应
  const opt = g.claims[seat];
  if (!opt) return 'notWaiting';
  if (g.responses[seat]) return 'alreadyChosen';
  switch (a.type) {
    case 'pass': break;
    case 'hu': if (!opt.hu) return 'cantHu'; break;
    case 'peng': if (!opt.peng) return 'cantPeng'; break;
    case 'gang': if (!opt.gang) return 'cantGang'; break;
    case 'chi': {
      if (!a.tiles || a.tiles.length !== 2 || !opt.chi.some((o) => o[0] === a.tiles[0] && o[1] === a.tiles[1])) return 'cantChi';
      break;
    }
    default: return 'claimOnly';
  }
  g.responses[seat] = a;
  g.seq++;
  resolveClaims(g);
  return null;
}

function doDiscard(g: Game, seat: number, tile: number): string | null {
  const pl = g.p[seat];
  if (!legal(g, seat).discard.includes(tile)) return !pl.hand.includes(tile) ? 'noTile' : kindOf(tile) === g.deKind ? 'wildBan' : 'chiBan';
  removeTiles(pl.hand, [tile]);
  pl.discards.push(tile);
  pl.chiBan = -1;
  g.drawn = -1;
  g.firstTurn = false;
  g.seq++;
  ev(g, { type: 'discard', seat, tile });
  // 牌墙已到流局线（摸最后一张的人没自摸）：直接流局，不再给别人点炮、吃碰（RULES 第 4 节，dir1 P0-03）
  if (g.wall.length <= g.rules.reserveTiles) { endDraw(g); return null; }
  const kind = kindAs(g, tile);
  g.discard = { tile, seat };
  g.claims = [null, null, null, null];
  g.responses = [null, null, null, null];
  let any = false;
  if (!isWildTile(g, tile)) {
    for (let s = 0; s < 4; s++) {
      if (s === seat) continue;
      const o = g.p[s];
      const cnt = realCount(g, s, kind);
      const opt: ClaimOpt = {
        hu: !o.noHu && canHuWith(g, s, kind),
        peng: cnt >= 2 && !o.noPeng.includes(kind),
        gang: cnt >= 3 && g.wall.length > g.rules.reserveTiles,
        chi: s === next(seat) ? chiOptions(g, s, kind) : [],
      };
      if (opt.hu || opt.peng || opt.gang || opt.chi.length) { g.claims[s] = opt; any = true; }
    }
  }
  if (any) { g.phase = 'claim'; return null; }
  g.discard = null;
  advance(g, next(seat));
  return null;
}

function chiOptions(g: Game, seat: number, kind: number): number[][] {
  if (!isSuit(kind)) return [];
  const r = kind % 9;
  const out: number[][] = [];
  const pick = (k: number) => g.p[seat].hand.find((t) => !isWildTile(g, t) && kindAs(g, t) === k);
  for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
    if (r + a < 0 || r + b > 8) continue;
    const ta = pick(kind + a), tb = pick(kind + b);
    if (ta === undefined || tb === undefined) continue;
    // 叫吃不打：吃完手里除了吃进的那种牌就没别的可打，这种吃法不给（dir1 P1-05）
    if (!g.p[seat].hand.some((t) => t !== ta && t !== tb && kindAs(g, t) !== kind)) continue;
    out.push([ta, tb]);
  }
  return out;
}

function priority(g: Game, seat: number, a: Action, from: number): number {
  const dist = (seat - from + 4) % 4; // 1 下家 2 对家 3 上家
  if (a.type === 'hu') return 100 - dist;
  if (a.type === 'peng' || a.type === 'gang') return 50;
  if (a.type === 'chi') return 10;
  return 0;
}
function potential(g: Game, seat: number, from: number): number {
  const o = g.claims[seat]!;
  if (o.hu) return 100 - (seat - from + 4) % 4;
  if (o.peng || o.gang) return 50;
  if (o.chi.length) return 10;
  return 0;
}

function resolveClaims(g: Game) {
  const from = g.phase === 'robkong' ? g.rob!.seat : g.discard!.seat;
  let best = -1, bestP = 0;
  let pendingMax = 0;
  for (let s = 0; s < 4; s++) {
    if (!g.claims[s]) continue;
    const r = g.responses[s];
    if (!r) { pendingMax = Math.max(pendingMax, potential(g, s, from)); continue; }
    const p = priority(g, s, r, from);
    if (p > bestP) { bestP = p; best = s; }
  }
  if (pendingMax > bestP) return; // 还有人可能要更高的
  // 记过胡、过碰
  for (let s = 0; s < 4; s++) {
    const o = g.claims[s], r = g.responses[s];
    if (!o || !r || s === best) continue;
    if (g.sysPass?.[s] && r.type === 'pass') continue; // 系统替他过的，不拿来罚他
    if (o.hu && r.type !== 'hu') g.p[s].noHu = true;
    if (o.peng && r.type !== 'peng' && r.type !== 'gang' && r.type !== 'hu' && g.discard) g.p[s].noPeng.push(kindAs(g, g.discard.tile));
  }
  if (best >= 0 && g.claims[best]!.hu && g.responses[best]!.type !== 'hu') g.p[best].noHu = true;
  // 能碰却选了吃：也算放过一次碰（RULES §3 过碰不碰）
  if (best >= 0 && g.claims[best]!.peng && g.responses[best]!.type === 'chi' && g.discard) g.p[best].noPeng.push(kindAs(g, g.discard.tile));
  g.claims = [null, null, null, null];
  g.sysPass = undefined;
  const resp = best >= 0 ? g.responses[best]! : null;
  g.responses = [null, null, null, null];

  if (g.phase === 'robkong') {
    const rob = g.rob!;
    g.rob = null;
    if (resp && resp.type === 'hu') {
      win(g, best, rob.tile, 'rob', rob.seat);
      return;
    }
    finishAddKong(g, rob.seat, rob.tile, rob.kind);
    return;
  }
  const d = g.discard!;
  g.discard = null;
  if (!resp || resp.type === 'pass') { advance(g, next(d.seat)); return; }
  const kind = kindAs(g, d.tile);
  if (resp.type === 'hu') { win(g, best, d.tile, 'discard', d.seat); return; }
  removeTiles(g.p[d.seat].discards, [d.tile]);
  const pl = g.p[best];
  if (resp.type === 'peng') {
    const t = takeReal(g, best, kind, 2);
    pl.melds.push({ type: 'peng', kind, tiles: [...t, d.tile], from: d.seat, claimed: d.tile });
    ev(g, { type: 'peng', seat: best, kind });
    g.turn = best; g.phase = 'play'; g.drawn = -1; g.afterKong = false;
  } else if (resp.type === 'gang') {
    const t = takeReal(g, best, kind, 3);
    pl.melds.push({ type: 'mgang', kind, tiles: [...t, d.tile], from: d.seat, claimed: d.tile });
    ev(g, { type: 'gang', seat: best, kind });
    g.turn = best;
    draw(g, best, true, true);
  } else if (resp.type === 'chi') {
    removeTiles(pl.hand, resp.tiles);
    const kinds = [...resp.tiles.map((t) => kindAs(g, t)), kind].sort((a, b) => a - b);
    pl.melds.push({ type: 'chi', kind: kinds[0], tiles: [...resp.tiles, d.tile], from: d.seat, claimed: d.tile });
    pl.chiBan = kind;
    ev(g, { type: 'chi', seat: best, kind: kinds[0] });
    g.turn = best; g.phase = 'play'; g.drawn = -1; g.afterKong = false;
  }
}

function doSelfGang(g: Game, seat: number, kind: number): string | null {
  if (!legal(g, seat).gangs.includes(kind)) return 'cantGang';
  const pl = g.p[seat];
  const peng = pl.melds.find((m) => m.type === 'peng' && m.kind === kind);
  g.seq++;
  g.firstTurn = false;
  if (realCount(g, seat, kind) === 4) {
    const t = takeReal(g, seat, kind, 4);
    pl.melds.push({ type: 'agang', kind, tiles: t, from: -1, claimed: -1 });
    ev(g, { type: 'agang', seat, kind });
    draw(g, seat, true, true);
    return null;
  }
  if (!peng) return 'cantGang';
  const tile = takeReal(g, seat, kind, 1)[0];
  // 抢杠胡
  g.claims = [null, null, null, null];
  g.responses = [null, null, null, null];
  let any = false;
  for (let s = 0; s < 4; s++) {
    if (s === seat || g.p[s].noHu) continue;
    if (canHuWith(g, s, kind)) { g.claims[s] = { hu: true, peng: false, gang: false, chi: [] }; any = true; }
  }
  if (any) {
    g.phase = 'robkong';
    g.rob = { seat, tile, kind };
    g.drawn = -1;
    ev(g, { type: 'bgang-try', seat, kind });
    return null;
  }
  finishAddKong(g, seat, tile, kind);
  return null;
}

function finishAddKong(g: Game, seat: number, tile: number, kind: number) {
  const m = g.p[seat].melds.find((x) => x.type === 'peng' && x.kind === kind)!;
  m.type = 'bgang';
  m.tiles.push(tile);
  ev(g, { type: 'bgang', seat, kind });
  g.turn = seat;
  draw(g, seat, true, true);
}

function advance(g: Game, seat: number) {
  g.turn = seat;
  draw(g, seat, false, false);
}

function draw(g: Game, seat: number, fromTail: boolean, afterKong: boolean) {
  const pl = g.p[seat];
  for (;;) {
    if (g.wall.length <= g.rules.reserveTiles) { endDraw(g); return; }
    const t = fromTail ? tailDraw(g) : headDraw(g);
    if (kindOf(t) === g.flowerKind) {
      pl.flowers.push(t);
      ev(g, { type: 'flower', seat, tile: t });
      if (pl.flowers.length >= 4) { win(g, seat, -1, 'manguan'); return; }
      fromTail = true;
      afterKong = false; // 补花摸到的不算杠上开花
      continue;
    }
    pl.hand.push(t);
    pl.noHu = false;
    pl.noPeng = [];
    g.drawn = t;
    g.afterKong = afterKong;
    g.lastTile = g.wall.length === g.rules.reserveTiles;
    g.turn = seat;
    g.phase = 'play';
    ev(g, { type: 'draw', seat });
    return;
  }
}

function endDraw(g: Game) {
  g.phase = 'over';
  g.seq++;
  g.claims = [null, null, null, null];
  g.responses = [null, null, null, null];
  g.result = {
    type: 'draw', winner: null, how: null, from: null, winTile: -1, players: null,
    transfers: [], money: [0, 0, 0, 0], nextDealer: next(g.dealer),
  };
  ev(g, { type: 'liuju', seat: -1 });
}

function win(g: Game, seat: number, tile: number, how: WinHow, from: number | null = null) {
  const R = g.rules;
  const players: PlayerResult[] = [];
  const meldLite = (s: number) => g.p[s].melds.map((m) => ({ type: m.type, kind: m.kind }));
  for (let s = 0; s < 4; s++) {
    const pl = g.p[s];
    const sw = seatWind(s, g.dealer);
    let score: Score;
    let hand = pl.hand.slice();
    if (s === seat) {
      if (how !== 'zimo' && how !== 'manguan' && tile >= 0) hand.push(tile);
      if (how === 'manguan') score = scoreManguan(pl.flowers.length, R);
      else {
        const kinds = hand.filter((t) => kindOf(t) !== g.deKind).map((t) => kindAs(g, t));
        const wilds = hand.length - kinds.length;
        score = scoreWinner({
          seatWind: sw, deKind: g.deKind, flowerKind: g.flowerKind,
          melds: meldLite(s), flowers: pl.flowers.length,
          handKinds: kinds, wilds, whiteAs: g.whiteAs ?? -1,
          winTile: tile < 0 ? null : kindOf(tile) === g.deKind ? 'wild' : kindAs(g, tile),
          selfDraw: how === 'zimo', robKong: how === 'rob',
          kongBloom: how === 'zimo' && g.afterKong, lastTile: how === 'zimo' && g.lastTile,
        }, R);
      }
    } else {
      score = scoreLoser({
        seatWind: sw, melds: meldLite(s), flowers: pl.flowers.length,
        handKinds: hand.filter((t) => kindOf(t) !== g.deKind).map((t) => kindAs(g, t)),
        wilds: hand.filter((t) => kindOf(t) === g.deKind).length,
      }, R);
    }
    let groups: ResultGroup[] | undefined;
    if (score.groups) {
      groups = groupTiles(hand, g.deKind, score.groups, score.winAt, tile, (t) => kindAs(g, t));
      const { groups: _g, winAt: _w, ...rest } = score;
      score = rest;
    }
    players.push({ score, hand, melds: pl.melds, flowers: pl.flowers, ...(groups ? { groups } : {}) });
  }
  const st = settle(players.map((p) => p.score.points), seat, g.dealer, R);
  g.phase = 'over';
  g.seq++;
  g.claims = [null, null, null, null];
  g.responses = [null, null, null, null];
  g.result = {
    type: 'win', winner: seat, how, from, winTile: tile,
    players, transfers: st.transfers, money: st.money,
    nextDealer: seat === g.dealer ? g.dealer : next(g.dealer),
  };
  ev(g, { type: 'hu', seat, tile });
}

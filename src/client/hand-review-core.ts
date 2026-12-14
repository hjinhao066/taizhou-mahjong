// 关键一手复盘的记录规则（老大 12-13）：不碰页面、不碰 i18n，单测直接跑（test/hand-review.test.ts）。
// 只记满足全部条件的一手：
//  - 单人三电脑，本人亲手点出（预打、托管代打不算），观战、没座位不算；
//  - 出牌当刻我看得到的数据（手牌、合法舍牌、四家牌河、亮出的组、翻出的得），不靠最终牌河或对手暗牌反推；
//  - 当时合法舍牌里，实打的牌和至少一个不同牌种都有听口，且听口不同；
//  - 服务器确认了才记：收到带本人这张牌、编号比出牌前新的出牌事件；被拒、断线、迟到的旧帧一律作废。
// 一局只留一份最有价值的；换局、换房、换座、离桌都清空。算听口用 engine/waits 的 discardWaits（调用方把 ting.ts
// 已缓存的结果传进来）、seenTiles、leftOf；没有选择的出牌（绝大多数）这里只做几次数组判断，不重算。
import { leftOf, seenTiles, type Wait } from '../engine/waits';
import { WHITE } from '../engine/tiles';
import { handKey } from './hand-key';

const kindOf = (id: number) => id >> 2;

export interface Option { kind: number; waits: Wait[]; total: number }
export interface Snap {
  key: string; code: string; seat: number;
  /** 出牌前的 game.seq；事件号（出牌前最后一个） */
  seq: number; top: number;
  /** 当时整手（含刚摸的）、刚摸的那张（没有为 -1）、当时合法舍牌 */
  hand: number[]; drawn: number; legal: number[];
  melds: { type: string; tiles: number[] }[]; flowers: number[];
  deKind: number; flowerKind: number; wilds: boolean;
  /** 实打的那张牌、它的牌种 */
  tile: number; actual: number;
  /** 每种合法舍牌一项：打它之后听哪些、各未见几张（不听牌 waits 为空） */
  options: Option[];
  score: number;
}
interface Pending {
  key: string; tile: number; seq: number; top: number;
  raw: {
    hand: number[]; drawn: number; legal: number[]; melds: Snap['melds']; flowers: number[];
    deKind: number; flowerKind: number; wilds: boolean; seen: number[]; marks: [number, number[]][];
    /** 13 张版白板顶替的那种牌（-1 没有）：听这种牌时未见张数数的是白板（和 waitsWithLeft 一样，找虫 12-13） */
    whiteAs: number;
  };
}

/** 两组听口是不是同一批牌（不看顺序）；缺一方不算相同 */
export function sameWaits(a: number[] | undefined, b: number[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const x = a.slice().sort((p, q) => p - q), y = b.slice().sort((p, q) => p - q);
  return x.every((k, i) => k === y[i]);
}

/** 实打的牌种有听口，且至少一个别的牌种听口不同 */
export function hasChoice(marks: Map<number, number[]>, kind: number): boolean {
  const mine = marks.get(kind);
  if (!mine?.length) return false;
  for (const [k, w] of marks) if (k !== kind && w.length && !sameWaits(w, mine)) return true;
  return false;
}

const copyMelds = (ms: any[] | undefined): Snap['melds'] => (ms ?? []).map((m) => ({ type: String(m.type), tiles: (m.tiles ?? []).slice() }));

export class HandReview {
  private key = '';
  private code = '';
  private seat = -1;
  private tainted = false;
  private pending: Pending | null = null;
  private best: Snap | null = null;

  /** 离桌、换房、重连失败：全清 */
  reset() { this.key = ''; this.code = ''; this.seat = -1; this.tainted = false; this.pending = null; this.best = null; }
  /** 被服务器拒了（err）或连接断了：还没确认的那一手不记 */
  fail() { this.pending = null; }
  /** 当前存着的片段（不看是不是结算页，测试和调试用） */
  peek(): Snap | null { return this.best; }

  private begin(v: any, key: string) {
    this.key = key; this.code = v.code; this.seat = v.me; this.tainted = false; this.pending = null; this.best = null;
  }
  /** 新的一局（局 id 或房间变了）、打牌中座位变了：从头开始 */
  private sync(v: any) {
    const key = handKey(v);
    if (key !== this.key || v.code !== this.code || (v.stage === 'playing' && v.me !== this.seat)) this.begin(v, key);
  }

  /** 收到服务器的一帧（每帧都要喂，包括没轮到我的） */
  state(v: any, watch: boolean) {
    if (!v || watch || v.me < 0) { this.reset(); return; }
    this.sync(v);
    if (v.stage === 'playing') {
      // 桌上出现第二个真人：这一局不是「单人三电脑」，整局作废（之后他走了也不恢复）
      for (let s = 0; s < 4; s++) if (s !== this.seat && v.seats?.[s] && !v.seats[s].bot) this.tainted = true;
      if (!v.seats?.[this.seat] || v.seats[this.seat].bot) this.tainted = true;
      if (v.seats?.[this.seat]?.auto) this.pending = null; // 托管中：电脑替我打的不算我的选择
    }
    const p = this.pending;
    if (!p) return;
    const g = v.game;
    if (!g || p.key !== this.key || this.tainted || v.seats?.[this.seat]?.auto) { this.pending = null; return; }
    const hit = (g.evs ?? []).some((e: any) => e.type === 'discard' && e.seat === this.seat && e.tile === p.tile && (e.n ?? 0) > p.top);
    if (hit) { this.pending = null; this.commit(p); return; }
    if (g.seq !== p.seq) this.pending = null; // 局面已经往前走了却没见到我这张：被拒、被别的动作顶掉
  }

  /** 玩家点出一张牌（已发给服务器）；marks 是 tingMarks(v)（打出每种牌后听什么，ting.ts 已缓存）。记下待确认的一手则返回 true */
  send(v: any, tile: number, marks: Map<number, number[]>, queued = false): boolean {
    this.pending = null;
    if (queued || !v || v.me < 0 || v.stage !== 'playing') return false;
    this.sync(v);
    const g = v.game, me = v.me;
    const me0 = v.seats?.[me];
    if (this.tainted || !g || !me0 || me0.bot || me0.auto) return false;
    for (let s = 0; s < 4; s++) if (s !== me && v.seats[s] && !v.seats[s].bot) return false;
    const P = g.players?.[me];
    if (g.phase !== 'play' || g.turn !== me || !g.legal?.discard?.includes(tile) || !P?.hand?.includes(tile) || P.hand.length % 3 !== 2) return false;
    if (!hasChoice(marks, kindOf(tile))) return false;
    const evs: any[] = g.evs ?? [];
    this.pending = {
      key: this.key, tile, seq: g.seq, top: evs.length ? evs[evs.length - 1].n ?? 0 : 0,
      raw: {
        hand: P.hand.slice(), drawn: g.drawn >= 0 && P.hand.includes(g.drawn) ? g.drawn : -1, legal: g.legal.discard.slice(),
        melds: copyMelds(P.melds), flowers: (P.flowers ?? []).slice(), deKind: g.deKind, flowerKind: g.flowerKind, wilds: g.wilds !== false,
        seen: seenTiles(g, me), marks: [...marks].map(([k, w]) => [k, w.slice()] as [number, number[]]), whiteAs: g.whiteAs ?? -1,
      },
    };
    return true;
  }

  /** 服务器确认了：算每种合法舍牌的听口和未见张数，留下分数最高的（同分留先出现的） */
  private commit(p: Pending) {
    const { raw } = p;
    const seen = new Set(raw.seen), marks = new Map(raw.marks);
    const actual = kindOf(p.tile);
    const options: Option[] = [...new Set(raw.legal.map(kindOf))].sort((a, b) => a - b).map((kind) => {
      const wa = raw.whiteAs;
      const waits = (marks.get(kind) ?? []).map((k) => ({ kind: k, left: leftOf(k === wa && wa >= 0 ? WHITE : k, seen) }));
      return { kind, waits, total: waits.reduce((a, w) => a + w.left, 0) };
    });
    const mine = options.find((o) => o.kind === actual);
    if (!mine) return;
    let score = 0;
    for (const o of options) {
      if (o === mine || !o.waits.length || sameWaits(o.waits.map((w) => w.kind), mine.waits.map((w) => w.kind))) continue;
      score = Math.max(score, Math.abs(o.total - mine.total) * 100 + Math.abs(o.waits.length - mine.waits.length) * 10 + 1);
    }
    if (!score) return;
    const snap: Snap = {
      key: p.key, code: this.code, seat: this.seat, seq: p.seq, top: p.top,
      hand: raw.hand, drawn: raw.drawn, legal: raw.legal, melds: raw.melds, flowers: raw.flowers,
      deKind: raw.deKind, flowerKind: raw.flowerKind, wilds: raw.wilds, tile: p.tile, actual, options, score,
    };
    if (!this.best || snap.score > this.best.score) this.best = snap;
  }

  /** 结算页能不能显示、显示哪一份：只给打这局的那个人，且这局是单人三电脑 */
  get(v: any, watch: boolean): Snap | null {
    const b = this.best;
    if (!b || watch || this.tainted || !v || v.stage !== 'result' || !v.game?.result) return null;
    if (v.code !== this.code || handKey(v) !== this.key) return null;
    if (typeof v.playedMe !== 'number' || v.playedMe < 0 || v.playedMe !== this.seat || !Array.isArray(v.played)) return null;
    for (let s = 0; s < 4; s++) {
      const x = v.played[s];
      if (s === this.seat ? !x || x.bot : !x || !x.bot) return null;
    }
    return b;
  }
}

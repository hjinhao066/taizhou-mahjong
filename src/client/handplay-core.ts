// 手牌上的两件事（老大 12-12），纯函数，不碰 DOM：
// 1. 吃碰提示：上家打出能吃的牌，手里能参与吃的牌全亮；直接点手里的牌选吃法
// 2. 预打（铁打）：没轮到自己时预选一张，轮到时按条件自动打出
import { handKey } from './hand-key';

const kindOf = (id: number) => Math.floor(id / 4);

export interface ClaimHL {
  /** 能吃时可以点的牌（按种类：手里两张同样的八条都能点） */
  chiKinds: number[];
  /** 能碰、能杠时手里那两张/三张 */
  pengIds: number[];
}

/** 吃碰阶段手里哪些牌要亮。chi 是服务器给的吃法（每种两张牌的编号） */
export function claimHL(hand: number[], claimTile: number, C: { chi?: number[][]; peng?: boolean; gang?: boolean } | null | undefined): ClaimHL {
  if (!C || claimTile < 0) return { chiKinds: [], pengIds: [] };
  const chiKinds = [...new Set((C.chi ?? []).flat().map(kindOf))].sort((a, b) => a - b);
  const k = kindOf(claimTile);
  const pengIds = C.peng || C.gang ? hand.filter((id) => kindOf(id) === k) : [];
  return { chiKinds, pengIds };
}

export type ChiTap =
  | { do: 'chi'; pair: number[]; i: number }
  | { do: 'pick'; first: number; partners: number[] }
  | { do: 'cancel' }
  | { do: 'none' };

/**
 * 点了手里一张牌（种类 kind）。first 是上一下点的种类（二选一等第二下时），没有是 -1。
 * - 只有一种吃法含这张：直接吃
 * - 两种以上：等第二下，亮出每种吃法的另一张（partners）
 * - 第二下点在 partners 上：吃那一种；点回第一张或别的：取消二选一
 */
export function chiTap(chi: number[][], kind: number, first: number): ChiTap {
  const kinds = (p: number[]) => p.map(kindOf);
  if (first >= 0) {
    if (kind === first) return { do: 'cancel' };
    const i = chi.findIndex((p) => kinds(p).includes(first) && kinds(p).includes(kind));
    if (i >= 0) return { do: 'chi', pair: chi[i], i };
    // 点了别的能吃的牌：当成重新开始点
  }
  const opts = chi.map((p, i) => ({ p, i })).filter(({ p }) => kinds(p).includes(kind));
  // 同一种组合可能给了两次（手里两张八条）：按种类去重
  const uniq = opts.filter((o, j) => opts.findIndex((x) => kinds(x.p).sort().join() === kinds(o.p).sort().join()) === j);
  if (!uniq.length) return first >= 0 ? { do: 'cancel' } : { do: 'none' };
  if (uniq.length === 1) return { do: 'chi', pair: uniq[0].p, i: uniq[0].i };
  const partners = [...new Set(uniq.flatMap(({ p }) => kinds(p).filter((x) => x !== kind)))].sort((a, b) => a - b);
  return { do: 'pick', first: kind, partners };
}

// ---------- 预打 ----------
export interface Queued { id: number; key: string }
export type QueueDecision =
  | { do: 'wait' }                         // 还没轮到 / 等玩家自己选（能胡、能杠），标记保留
  | { do: 'clear'; why: 'used' | 'same' | 'set' | 'ban' | 'gone' } // 取消预打
  | { do: 'play'; id: number };            // 放完摸牌动画后打出

/** 每次收到牌桌状态时判断：预打的那张该怎么办 */
export function queueDecide(v: any, q: Queued | null, watch: boolean): QueueDecision {
  if (!q) return { do: 'wait' };
  const g = v?.game;
  if (!g || watch || v.stage !== 'playing' || handKey(v) !== q.key) return { do: 'clear', why: 'gone' };
  const P = g.players?.[v.me];
  if (!P?.hand) return { do: 'clear', why: 'gone' };
  // 吃碰时用掉了
  if (!P.hand.includes(q.id)) return { do: 'clear', why: 'used' };
  if (v.seats?.[v.me]?.auto) return { do: 'wait' }; // 托管中电脑在打：不插手
  const L = g.legal;
  if (!(g.phase === 'play' && g.turn === v.me && L)) return { do: 'wait' };
  // 摸到同一种牌：取消，让玩家自己定
  if (g.drawn >= 0 && g.drawn !== q.id && kindOf(g.drawn) === kindOf(q.id)) return { do: 'clear', why: 'same' };
  // 摸到的牌和手里的牌凑出新的刻子或顺子（老大 12-13）：取消，让玩家自己判断
  if (g.drawn >= 0 && g.drawn !== q.id && newSet(P.hand, g.drawn, g.deKind ?? -1)) return { do: 'clear', why: 'set' };
  // 能自摸、能暗杠补杠：停下来让玩家选，标记留着
  if (L.hu || L.gangs?.length) return { do: 'wait' };
  if (!L.discard?.includes(q.id)) return { do: 'clear', why: 'ban' };
  return { do: 'play', id: q.id };
}

/** 这张能不能预打：得（赖子）不能打 */
export function queueBan(v: any, id: number): 'de' | null {
  const g = v?.game;
  if (g && g.deKind >= 0 && kindOf(id) === g.deKind) return 'de';
  return null;
}

/**
 * 摸进来的 drawn 有没有和手里的牌凑出「摸牌前不存在、摸牌后新出现」的刻子或顺子（老大 12-13，预打成组取消）。
 * hand 含 drawn（服务器给的手牌已经把摸的牌放进去了）。数牌按种类计数：某个组合（三张同样的、或同花色连着三张）
 * 摸牌后能凑的组数比摸牌前多，就算新出现。预打那张也算手里的牌（能和它连成顺子）。
 * 得（赖子）不算万能牌，也不拿它本身的牌面去凑（deKind 的牌整个不算）；摸到的是得也不算。
 */
export function newSet(hand: number[], drawn: number, deKind = -1): boolean {
  const d = kindOf(drawn);
  if (d === deKind) return false;
  const cnt = new Map<number, number>();
  let skipped = false;
  for (const id of hand) {
    if (id === drawn && !skipped) { skipped = true; continue; } // 摸牌前的手
    const k = kindOf(id);
    if (k !== deKind) cnt.set(k, (cnt.get(k) ?? 0) + 1);
  }
  const before = (k: number) => cnt.get(k) ?? 0;
  const after = (k: number) => before(k) + (k === d ? 1 : 0);
  // 刻子：三张一样
  if (Math.floor(after(d) / 3) > Math.floor(before(d) / 3)) return true;
  // 顺子：只有万、条、筒（种类 0–26），同一花色里含 d 的三种连张
  if (d >= 27) return false;
  const suit = Math.floor(d / 9), r = d % 9;
  for (let a = r - 2; a <= r; a++) {
    if (a < 0 || a + 2 > 8) continue;
    const ks = [0, 1, 2].map((i) => suit * 9 + a + i);
    const n0 = Math.min(...ks.map(before)), n1 = Math.min(...ks.map(after));
    if (n1 > n0) return true;
  }
  return false;
}

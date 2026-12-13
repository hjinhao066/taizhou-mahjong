// 听牌提示：等哪几张、每张还剩几张、打哪张能听。纯函数，前端用（和服务器「听牌」标签用同一个 canHuCounts，两边不会对不上）。
import { canHuCounts } from './hu';
import { KINDS, WHITE, kindOf } from './tiles';

export interface Wait { kind: number; left: number }

/** whiteAs：13 张版白板顶替的那种牌（RULES.md 6），-1 没有 */
function counts(hand: number[], deKind: number, whiteAs = -1): { c: number[]; w: number } {
  const c = new Array(KINDS).fill(0);
  let w = 0;
  for (const t of hand) {
    if (t < 0) continue;
    if (kindOf(t) === deKind) w++;
    else c[kindOf(t) === WHITE && whiteAs >= 0 ? whiteAs : kindOf(t)]++;
  }
  return { c, w };
}

/** 手里 3n+1 张时等哪几种牌。花牌那种不算；得（赖子）摸到总能胡，不单列，只有「只差得自己」时才列得 */
export function waitKinds(hand: number[], deKind: number, flowerKind: number, whiteAs = -1): number[] {
  if (hand.length % 3 !== 1) return [];
  const { c, w } = counts(hand, deKind, whiteAs);
  const out: number[] = [];
  for (let k = 0; k < KINDS; k++) {
    // 白板顶替时：得那种牌就是「摸到白板」，要列；白板本身不列
    if (k === flowerKind || (k === deKind && whiteAs !== deKind) || (k === WHITE && whiteAs >= 0)) continue;
    c[k]++;
    if (canHuCounts(c, w)) out.push(k);
    c[k]--;
  }
  if (!out.length && deKind >= 0 && deKind !== flowerKind && canHuCounts(c, w + 1)) out.push(deKind);
  return out;
}

/** 这种牌还剩几张：4 张减去自己看得到的（自己手牌、四家牌河、亮出的组、翻出来的得）。看不到的暗杠给的是 -1，不算 */
export function leftOf(kind: number, seen: Iterable<number>): number {
  let n = 0;
  for (const t of new Set(seen)) if (t >= 0 && kindOf(t) === kind) n++;
  return Math.max(0, 4 - n);
}

export function waitsWithLeft(hand: number[], deKind: number, flowerKind: number, seen: number[], whiteAs = -1): Wait[] {
  const set = new Set(seen);
  // 白板顶替的那种牌：还剩几张数的是白板
  return waitKinds(hand, deKind, flowerKind, whiteAs).map((kind) => ({ kind, left: leftOf(kind === whiteAs && whiteAs >= 0 ? WHITE : kind, set) }));
}

/** 手里 3n+2 张、轮到自己打：打出每种能打的牌后听哪些。key 是牌的种类；打了听不了的不放进来 */
export function discardWaits(hand: number[], discardable: number[], deKind: number, flowerKind: number, whiteAs = -1): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (hand.length % 3 !== 2) return out;
  for (const id of discardable) {
    const k = kindOf(id);
    if (out.has(k) || !hand.includes(id)) continue;
    const i = hand.indexOf(id);
    const rest = hand.slice(0, i).concat(hand.slice(i + 1));
    const ws = waitKinds(rest, deKind, flowerKind, whiteAs);
    if (ws.length) out.set(k, ws);
  }
  return out;
}

/** 四家看得到的牌：前端视图里能拿到的全部牌面 */
export function seenTiles(game: {
  deTile?: number;
  players: { hand: number[] | null; discards: number[]; melds: { tiles: number[] }[]; flowers?: number[] }[];
}, me: number): number[] {
  const out: number[] = [];
  game.players.forEach((p, s) => {
    if (s === me && p.hand) out.push(...p.hand);
    out.push(...p.discards);
    for (const m of p.melds) out.push(...m.tiles);
  });
  if (game.deTile !== undefined && game.deTile >= 0) out.push(game.deTile);
  return out.filter((t) => t >= 0);
}

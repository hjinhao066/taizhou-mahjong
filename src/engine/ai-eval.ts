// 规则电脑的算牌部分：向听（还差几张）、有效进张、安全度。只吃「计数」，不碰 Game，
// 所以这里不可能看到别人的暗手或牌墙（看得见什么由 ai.ts 的 buildView 决定）。
//
// 「差几张」need：手里的普通牌按 kind 计数 c、得 W 张，还要凑 m 组 + 1 对将，最少还缺几张牌。
// 3m+1 张的手 need=1 就是听牌（向听数 = need - 1）。得能顶任何牌，每张得直接少缺一张。
import { KINDS, isSuit } from './tiles';

// ---------- 一门牌的拆法：编码 (组 M, 搭子 T, 有没有对子 P) ----------
// e = M*1024 + T*8 + P，几门相加时 M、T 直接相加，P 变成「对子来源数」，>0 就算有对子
const ENC_M = 1024, ENC_T = 8;
const decM = (e: number) => Math.floor(e / ENC_M);
const decT = (e: number) => Math.floor((e % ENC_M) / ENC_T);
const decP = (e: number) => e % ENC_T;

/** 去掉被别的拆法全面压住的（M、T 都不多，也没多出对子） */
function pareto(xs: number[]): number[] {
  const out: number[] = [];
  for (const a of xs) {
    const am = decM(a), at = decT(a), ap = decP(a) > 0 ? 1 : 0;
    let dom = false;
    for (const b of xs) {
      if (a === b) continue;
      const bm = decM(b), bt = decT(b), bp = decP(b) > 0 ? 1 : 0;
      if (bm >= am && bt >= at && bp >= ap && (bm > am || bt > at || bp > ap)) { dom = true; break; }
    }
    if (!dom && !out.includes(a)) out.push(a);
  }
  return out;
}

const POW5 = [1, 5, 25, 125, 625, 3125, 15625, 78125, 390625];
const suitMemo = new Map<number, number[]>();
const MEMO_CAP = 50000; // 满了整个清掉；5 万条约 12 MB，Worker 128 MB 里放得下

/** 一门数牌（9 个计数，a 会被临时改动但会还原）的所有不被压住的拆法 */
function suitDecomp(a: number[], code: number): number[] {
  const hit = suitMemo.get(code);
  if (hit) return hit;
  let i = 0;
  while (i < 9 && a[i] === 0) i++;
  if (i === 9) return [0];
  const res: number[] = [];
  const sub = (delta: number, add: number) => { for (const e of suitDecomp(a, code + delta)) res.push(e + add); };
  // 刻子
  if (a[i] >= 3) { a[i] -= 3; sub(-3 * POW5[i], ENC_M); a[i] += 3; }
  // 顺子
  if (i <= 6 && a[i + 1] && a[i + 2]) {
    a[i]--; a[i + 1]--; a[i + 2]--;
    sub(-POW5[i] - POW5[i + 1] - POW5[i + 2], ENC_M);
    a[i]++; a[i + 1]++; a[i + 2]++;
  }
  // 对子（也算一个搭子）
  if (a[i] >= 2) { a[i] -= 2; sub(-2 * POW5[i], ENC_T + 1); a[i] += 2; }
  // 两面、边张
  if (i <= 7 && a[i + 1]) { a[i]--; a[i + 1]--; sub(-POW5[i] - POW5[i + 1], ENC_T); a[i]++; a[i + 1]++; }
  // 嵌张
  if (i <= 6 && a[i + 2]) { a[i]--; a[i + 2]--; sub(-POW5[i] - POW5[i + 2], ENC_T); a[i]++; a[i + 2]++; }
  // 孤张
  a[i]--; sub(-POW5[i], 0); a[i]++;
  const out = pareto(res);
  if (suitMemo.size >= MEMO_CAP) suitMemo.clear();
  suitMemo.set(code, out);
  return out;
}

function suitList(c: number[], s: number): number[] {
  const base = s * 9;
  const a = c.slice(base, base + 9);
  let code = 0;
  for (let i = 0; i < 9; i++) code += a[i] * POW5[i];
  return suitDecomp(a, code);
}

/** 字牌：每种独立，3 张及以上算一组、2 张算对子；另给一种「拿一个刻子当将」的拆法 */
function honorList(c: number[]): number[] {
  let M = 0, T = 0;
  for (let k = 27; k < KINDS; k++) {
    if (c[k] >= 3) M++;
    else if (c[k] === 2) T++;
  }
  const main = M * ENC_M + T * ENC_T + (T > 0 ? 1 : 0);
  return M > 0 ? pareto([main, (M - 1) * ENC_M + (T + 1) * ENC_T + 1]) : [main];
}

function merge(a: number[], b: number[]): number[] {
  if (a.length === 1 && a[0] === 0) return b;
  if (b.length === 1 && b[0] === 0) return a;
  const out: number[] = [];
  for (const x of a) for (const y of b) out.push(x + y);
  return pareto(out);
}

/** 按拆法算还缺几张。N 普通牌张数，W 得的张数，m 还要凑几组 */
export function needOfEnc(e: number, N: number, W: number, m: number): number {
  const M = decM(e), T = decT(e), P = decP(e);
  let best = 99;
  for (let head = 0; head <= (P > 0 && T > 0 ? 1 : 0); head++) {
    const Mp = Math.min(M, m);
    const Tp = Math.min(T - head, m - Mp);
    const E = m - Mp - Tp;
    const F = N - 3 * Mp - 2 * Tp - 2 * head;
    let cost = Tp + 3 * E + (head ? 0 : 2);
    cost -= Math.max(0, Math.min(F, E + (head ? 0 : 1)));
    if (cost < best) best = cost;
  }
  return Math.max(0, best - W);
}

function minNeed(list: number[], N: number, W: number, m: number): number {
  let best = 99;
  for (const e of list) { const n = needOfEnc(e, N, W, m); if (n < best) best = n; }
  return best;
}

const sum = (c: number[]) => { let n = 0; for (const x of c) n += x; return n; };

/** 一般牌型（顺子、刻子都行）还缺几张 */
export function need(c: number[], W: number, m: number): number {
  const all = merge(merge(merge(suitList(c, 0), suitList(c, 1)), suitList(c, 2)), honorList(c));
  return minNeed(all, sum(c), W, m);
}

/** 碰碰胡牌型（只要刻子）还缺几张 */
export function needPungs(c: number[], W: number, m: number): number {
  let M = 0, T = 0, N = 0;
  for (let k = 0; k < KINDS; k++) {
    N += c[k];
    if (c[k] >= 3) M++;
    else if (c[k] === 2) T++;
  }
  let best = needOfEnc(M * ENC_M + T * ENC_T + (T > 0 ? 1 : 0), N, W, m);
  if (M > 0) best = Math.min(best, needOfEnc((M - 1) * ENC_M + (T + 1) * ENC_T + 1, N, W, m));
  return best;
}

export type PlanKind = 'fast' | 'pp' | 'mix' | 'pure';

/** 按打法把用不上的牌去掉：一色只留那门（混一色再留字牌） */
export function restrict(c: number[], plan: PlanKind, suit: number): number[] {
  if (plan === 'fast' || plan === 'pp') return c;
  const r = c.slice();
  for (let k = 0; k < KINDS; k++) {
    if (isSuit(k) ? Math.floor(k / 9) !== suit : plan === 'pure') r[k] = 0;
  }
  return r;
}

export function needPlan(c: number[], W: number, m: number, plan: PlanKind, suit: number): number {
  if (plan === 'pp') return needPungs(c, W, m);
  return need(restrict(c, plan, suit), W, m);
}

/**
 * 有效进张：再摸哪些牌能少缺一张，按「我看不见的还剩几张」加总。
 * unseen 只来自自己看得见的牌（手牌、河、亮牌、花、翻出的得），见 ai.ts。
 * 摸到得永远有用（只要还缺牌）。
 */
export function ukeire(c: number[], W: number, m: number, plan: PlanKind, suit: number, unseen: number[], deKind: number, flowerKind: number, cur?: number): number {
  const base = restrict(c, plan, suit);
  const now = cur ?? needPlan(base, W, m, plan, suit);
  if (now <= 0) return 0;
  let u = 0;
  if (deKind >= 0) u += unseen[deKind];
  if (plan === 'pp') {
    for (let k = 0; k < KINDS; k++) {
      if (k === deKind || k === flowerKind || base[k] === 0 || base[k] >= 3) continue;
      base[k]++;
      if (needPungs(base, W, m) < now) u += unseen[k];
      base[k]--;
    }
    return u;
  }
  // 只试「沾边」的牌：同门 ±2 有牌，或手里有的字牌
  const N = sum(base);
  const flush = plan === 'mix' || plan === 'pure';
  const arrs = [0, 1, 2].map((s) => base.slice(s * 9, s * 9 + 9));
  const codes = arrs.map((a) => { let code = 0; for (let i = 0; i < 9; i++) code += a[i] * POW5[i]; return code; });
  const lists = [suitDecomp(arrs[0], codes[0]), suitDecomp(arrs[1], codes[1]), suitDecomp(arrs[2], codes[2]), honorList(base)];
  /** 摸进这张以后能不能少缺一张：拆法两两相加，找到一个就停 */
  const better = (own: number[], others: number[]) => {
    for (const x of own) for (const y of others) if (needOfEnc(x + y, N + 1, W, m) < now) return true;
    return false;
  };
  for (let s = 0; s < 4; s++) {
    if (s < 3 && flush && s !== suit) continue;
    if (s === 3 && plan === 'pure') continue;
    let others: number[] = [0];
    for (let o = 0; o < 4; o++) if (o !== s) others = merge(others, lists[o]);
    const lo = s * 9, hi = s < 3 ? lo + 9 : KINDS;
    for (let k = lo; k < hi; k++) {
      if (k === deKind || k === flowerKind || unseen[k] === 0) continue;
      let own: number[];
      if (s < 3) {
        const r = k - lo, a = arrs[s];
        // 一色打法去掉了别门的牌，手里牌少，不沾边的牌也可能有用：全试（挖虫 12-12 #1）
        if (!flush && !((r > 1 && a[r - 2]) || (r > 0 && a[r - 1]) || a[r] || (r < 8 && a[r + 1]) || (r < 7 && a[r + 2]))) continue;
        a[r]++;
        own = suitDecomp(a, codes[s] + POW5[r]);
        a[r]--;
      } else {
        if ((base[k] === 0 && !flush) || base[k] >= 3) continue;
        base[k]++;
        own = honorList(base);
        base[k]--;
      }
      if (better(own, others)) u += unseen[k];
    }
  }
  return u;
}

/** 测试用：清掉缓存 */
export function _clearMemo() { suitMemo.clear(); }

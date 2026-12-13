// 胡牌判定：手里的普通牌（按 kind 计数）+ W 张得（万能牌），能否凑成 n 组 + 1 对将。
import { KINDS, isSuit } from './tiles';

export interface Group {
  t: 'pung' | 'chow' | 'pair';
  /** 刻子、将：牌的 kind；顺子：第一张的 kind */
  k: number;
  /** 每个位置代表的牌 */
  slots: number[];
  /** 每个位置是不是得顶的 */
  wild: boolean[];
}

function firstNonZero(c: number[]): number {
  for (let i = 0; i < KINDS; i++) if (c[i] > 0) return i;
  return -1;
}

/** 快速判断能不能胡（不打分） */
export function canHuCounts(c0: number[], W: number): boolean {
  let n = W;
  for (const x of c0) n += x;
  if (n % 3 !== 2 || n < 2) return false;
  const c = c0.slice();
  const memo = new Set<string>();
  const go = (w: number, needPair: boolean): boolean => {
    const i = firstNonZero(c);
    if (i < 0) return needPair ? w >= 2 && (w - 2) % 3 === 0 : w % 3 === 0;
    const key = c.join(',') + '|' + w + (needPair ? 'p' : '');
    if (memo.has(key)) return false;
    // 刻子
    for (let r = Math.min(3, c[i]); r >= 1; r--) {
      if (3 - r > w) continue;
      c[i] -= r;
      const ok = go(w - (3 - r), needPair);
      c[i] += r;
      if (ok) return true;
    }
    // 将
    if (needPair) {
      for (let r = Math.min(2, c[i]); r >= 1; r--) {
        if (2 - r > w) continue;
        c[i] -= r;
        const ok = go(w - (2 - r), false);
        c[i] += r;
        if (ok) return true;
      }
    }
    // 顺子（i 是最小的那张，比它小的位置只能用得顶）
    if (isSuit(i)) {
      const base = i - (i % 9);
      for (let s = Math.max(base, i - 2); s <= i && s + 2 <= base + 8; s++) {
        let need = 0;
        const used: number[] = [];
        for (let k = s; k <= s + 2; k++) {
          if (k === i) { used.push(k); continue; }
          if (k > i && c[k] > 0) used.push(k);
          else need++;
        }
        if (need > w) continue;
        for (const k of used) c[k]--;
        const ok = go(w - need, needPair);
        for (const k of used) c[k]++;
        if (ok) return true;
      }
    }
    memo.add(key);
    return false;
  };
  return go(W, true);
}

/**
 * 列出所有拆法（用于打分取最高）。excludeWildKinds：得不能顶的牌（当花的那种）。
 * limit 防止病态输入跑太久。
 */
export function enumerateDecomps(c0: number[], W: number, excludeWildKinds: number[] = [], extraKinds: number[] = [], limit = 20000): Group[][] {
  let n = W;
  for (const x of c0) n += x;
  if (n % 3 !== 2) return [];
  const c = c0.slice();
  const out: Group[][] = [];
  const cur: Group[] = [];
  const wildTail = (w: number, needPair: boolean) => {
    // 只剩得：全用得组成的组，枚举代表哪种牌
    // 全是得的组：只挑打分上有区别的牌（字牌、幺九、一张中张、得本身），省得枚举 34 种
    const kinds: number[] = [];
    const chowStarts: number[] = [];
    for (let k = 27; k < KINDS; k++) kinds.push(k);
    for (let s = 0; s < 27; s += 9) {
      kinds.push(s, s + 4, s + 8);
      chowStarts.push(s, s + 3, s + 6);
    }
    for (const d of extraKinds) {
      if (d < 0) continue;
      if (!kinds.includes(d)) kinds.push(d);
      if (d < 27) for (let st = d - 2; st <= d; st++) if (st >= d - (d % 9) && st % 9 <= 6 && !chowStarts.includes(st)) chowStarts.push(st);
    }
    for (let i = kinds.length - 1; i >= 0; i--) if (excludeWildKinds.includes(kinds[i])) kinds.splice(i, 1);
    const sets = (w: number) => {
      if (w === 0) { out.push(cur.slice()); return; }
      if (out.length >= limit) return;
      for (const k of kinds) {
        cur.push({ t: 'pung', k, slots: [k, k, k], wild: [true, true, true] });
        sets(w - 3);
        cur.pop();
      }
      for (const k of chowStarts) {
        cur.push({ t: 'chow', k, slots: [k, k + 1, k + 2], wild: [true, true, true] });
        sets(w - 3);
        cur.pop();
      }
    };
    if (needPair) {
      for (const k of kinds) {
        cur.push({ t: 'pair', k, slots: [k, k], wild: [true, true] });
        sets(w - 2);
        cur.pop();
      }
    } else sets(w);
  };
  const go = (w: number, needPair: boolean) => {
    if (out.length >= limit) return;
    const i = firstNonZero(c);
    if (i < 0) {
      const rest = w - (needPair ? 2 : 0);
      if (rest < 0 || rest % 3 !== 0) return;
      wildTail(w, needPair);
      return;
    }
    for (let r = Math.min(3, c[i]); r >= 1; r--) {
      const nw = 3 - r;
      if (nw > w) continue;
      c[i] -= r;
      const wild = [false, false, false].map((_, idx) => idx >= r);
      cur.push({ t: 'pung', k: i, slots: [i, i, i], wild });
      go(w - nw, needPair);
      cur.pop();
      c[i] += r;
    }
    if (needPair) {
      for (let r = Math.min(2, c[i]); r >= 1; r--) {
        const nw = 2 - r;
        if (nw > w) continue;
        c[i] -= r;
        cur.push({ t: 'pair', k: i, slots: [i, i], wild: [false, nw > 0] });
        go(w - nw, false);
        cur.pop();
        c[i] += r;
      }
    }
    if (isSuit(i)) {
      const base = i - (i % 9);
      for (let s = Math.max(base, i - 2); s <= i && s + 2 <= base + 8; s++) {
        // 每个位置：低于 i 必须得；等于 i 用真牌；高于 i 可真可得
        const choices: boolean[][] = [[]];
        for (let k = s; k <= s + 2; k++) {
          const opts: boolean[] = k < i ? [true] : k === i ? [false] : c[k] > 0 ? [false, true] : [true];
          const next: boolean[][] = [];
          for (const pre of choices) for (const o of opts) next.push([...pre, o]);
          choices.splice(0, choices.length, ...next);
        }
        for (const wild of choices) {
          const need = wild.filter(Boolean).length;
          if (need > w) continue;
          for (let j = 0; j < 3; j++) if (!wild[j]) c[s + j]--;
          cur.push({ t: 'chow', k: s, slots: [s, s + 1, s + 2], wild });
          go(w - need, needPair);
          cur.pop();
          for (let j = 0; j < 3; j++) if (!wild[j]) c[s + j]++;
        }
      }
    }
  };
  go(W, true);
  return out;
}

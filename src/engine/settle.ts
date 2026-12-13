// 结算（RULES.md 5.4）：钱 = 牌点 ÷ pointDivisor × w（默认 pointDivisor = 10；方案 B 是 1，牌点直接当分），劣子不减半
import { capOf, divOf, type RuleConfig } from './config';

export interface Transfer {
  from: number; to: number;
  /** 这一笔的牌点基数（胡家牌点或差额） */
  base: number;
  /** w = 1/2（两个闲家之间） */
  half: boolean;
  /** 劣子：按封顶直接付，不减半 */
  liezi: boolean;
  money: number;
  kind: 'win' | 'diff';
  /** 结算页写式子用（老大 12-12，只加字段不改算法）：这一笔除以几（pointDivisor 或它的 2 倍，劣子按 pointDivisor；默认 10 或 20，方案 B 是 1 或 2） */
  div?: number;
  /** 收钱那家、付钱那家的牌点（互算的差额 = toPts − fromPts；付胡家的那笔 toPts 就是胡家牌点） */
  toPts?: number; fromPts?: number;
}

export function settle(points: number[], winner: number | null, dealer: number, cfg: RuleConfig): { transfers: Transfer[]; money: number[] } {
  const transfers: Transfer[] = [];
  const money = [0, 0, 0, 0];
  if (winner === null) return { transfers, money };
  const cap = capOf(cfg);
  const d = divOf(cfg);
  const capMoney = Math.ceil(cap / d);
  const isCap = (p: number) => p >= cap;
  const pay = (from: number, to: number, base: number, kind: Transfer['kind']) => {
    const half = from !== dealer && to !== dealer;
    const liezi = isCap(base) || (kind === 'diff' && (isCap(points[to]) || isCap(points[from])));
    const m = liezi ? capMoney : Math.ceil(base / (d * (half ? 2 : 1)));
    if (m <= 0) return;
    transfers.push({ from, to, base, half: half && !liezi, liezi, money: m, kind, div: d * (half && !liezi ? 2 : 1), toPts: points[to], fromPts: points[from] });
    money[from] -= m;
    money[to] += m;
  };
  const losers = [0, 1, 2, 3].filter((s) => s !== winner);
  for (const s of losers) pay(s, winner, points[winner], 'win');
  for (let a = 0; a < losers.length; a++) {
    for (let b = a + 1; b < losers.length; b++) {
      const i = losers[a], j = losers[b];
      const pi = points[i], pj = points[j];
      if (isCap(pi) && isCap(pj)) continue;
      if (pi === pj) continue;
      const [lo, hi] = pi < pj ? [i, j] : [j, i];
      if (isCap(points[hi])) pay(lo, hi, cap, 'diff');
      else pay(lo, hi, points[hi] - points[lo], 'diff');
    }
  }
  return { transfers, money };
}

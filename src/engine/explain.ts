// 结算页的式子（老大 12-12）：每一笔钱怎么算出来的。只读 settle 给的字段重算一遍，
// 测试逐笔对 settle 的 money，保证页面上写的每个数都和实际结算一样。
import { capOf, divOf, type RuleConfig } from './config';
import type { Transfer } from './settle';

export interface XferMath {
  kind: 'win' | 'diff';
  liezi: boolean;
  /** 收钱那家的牌点（付胡家：胡家牌点） */
  toPts: number;
  /** 付钱那家的牌点（只有互算用） */
  fromPts: number;
  /** 拿去除的数：胡家牌点，或差额 */
  base: number;
  /** 除以几：pointDivisor（有庄家、劣子），2 倍（两家都是闲家）。默认 10、20；方案 B（pointDivisor 1）是 1、2（× 1、× ½） */
  div: number;
  /** base ÷ div，没进位 */
  exact: number;
  /** 进位以后（劣子：封顶钱数） */
  core: number;
  /** 连庄扔弹（mahjong-streak-pwa 加在付胡家的每一笔上；没有就是 0） */
  rengDan: number;
  /** core + rengDan，应当等于 settle 的 money */
  money: number;
}

/** points：四家牌点（和传给 settle 的一样）；旧结果没有 div/toPts/fromPts 时从 points 补 */
export function xferMath(x: Transfer & { rengDan?: number }, points: number[], cfg: RuleConfig): XferMath {
  const rengDan = Math.max(0, Math.floor(Number(x.rengDan) || 0));
  const toPts = x.toPts ?? points[x.to] ?? 0;
  const fromPts = x.fromPts ?? points[x.from] ?? 0;
  const div = x.div ?? divOf(cfg) * (x.half ? 2 : 1);
  const base = x.liezi ? capOf(cfg) : x.kind === 'diff' ? toPts - fromPts : toPts;
  const exact = base / div;
  const core = x.liezi ? Math.ceil(capOf(cfg) / div) : x.base === 0 && x.kind === 'win' ? 0 : Math.ceil(exact);
  return { kind: x.kind, liezi: x.liezi, toPts, fromPts, base, div, exact, core, rengDan, money: core + rengDan };
}

/** 小数按最多 2 位写，去掉多余的 0（10.5、1.5、0.5） */
export const num = (n: number) => String(Math.round(n * 100) / 100);

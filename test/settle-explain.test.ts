// 老大 12-12：结算页每一笔钱都写出式子。xferMath 只读 settle 给的字段重算，这里逐笔对 settle 的 money。
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES as R, rulesFor } from '../src/engine/config';
import { xferMath, num } from '../src/engine/explain';
import { act, newGame, waitingOn, type Game } from '../src/engine/game';
import { decide } from '../src/engine/ai';
import { scoreLoser, scoreWinner } from '../src/engine/score';
import { settle, type Transfer } from '../src/engine/settle';
import { mulberry32, parseKinds, EAST, SOUTH, WEST, NORTH, WHITE } from '../src/engine/tiles';

const k = (s: string) => parseKinds(s);
const K = (s: string) => k(s)[0];

/** 每一笔：式子算出来的钱 = settle 的钱；四家净输赢 = 各笔加总 */
function checkAll(points: number[], transfers: Transfer[], money: number[], cfg = R) {
  const sum = [0, 0, 0, 0];
  for (const x of transfers) {
    const m = xferMath(x, points, cfg);
    expect(m.money).toBe(x.money);
    if (!m.liezi) {
      expect(m.base).toBe(x.base);
      expect(m.exact).toBe(m.base / m.div);
      expect(m.core).toBe(Math.ceil(m.exact));
    }
    sum[x.from] -= m.money; sum[x.to] += m.money;
  }
  expect(sum).toEqual(money);
}

function play(g: Game) {
  for (let i = 0; g.phase !== 'over'; i++) {
    const s = waitingOn(g)[0];
    if (act(g, s, decide(g, s)!)) throw new Error('bad act');
    if (i > 3000) throw new Error('stuck');
  }
  return g.result!;
}

describe('结算式子和 settle 逐笔一样', () => {
  it('例 1：庄家自摸 128 → 130；南 → 西 (40 − 10) ÷ 20 = 1.5 → 2；北 → 南 10 ÷ 20 = 0.5 → 1', () => {
    const win = scoreWinner({
      seatWind: EAST, deKind: K('7m'), flowerKind: WHITE,
      melds: [{ type: 'peng', kind: K('5z') }, { type: 'peng', kind: K('3s') }], flowers: 1,
      handKinds: k('999m 456p 24s 88p'), wilds: 1, winTile: K('5p'),
      selfDraw: true, robKong: false, kongBloom: false, lastTile: false,
    }, R);
    const south = scoreLoser({ seatWind: SOUTH, melds: [{ type: 'peng', kind: K('1z') }], flowers: 0, handKinds: k('555p 1357m 269s 13p 4z') }, R);
    const west = scoreLoser({ seatWind: WEST, melds: [{ type: 'peng', kind: K('6z') }, { type: 'agang', kind: K('2m') }], flowers: 0, handKinds: k('13579m 2468s 1p') }, R);
    const north = scoreLoser({ seatWind: NORTH, melds: [], flowers: 0, handKinds: k('13579m 2468s 13579p 12z') }, R);
    // 未胡家的明细：南 碰东风 4 + 暗刻五筒 4 = 8 胡 × 2⁰ = 8 → 10
    expect(south.items.map((i) => [i.k, i.hu ?? 0, i.fan ?? 0])).toEqual([['meld:peng', 4, 0], ['pung:concealed', 4, 0]]);
    expect([south.hu, south.fan, south.raw, south.points]).toEqual([8, 0, 8, 10]);
    expect([west.hu, west.fan, west.raw, west.points]).toEqual([20, 1, 40, 40]);
    expect(north.items).toEqual([]);
    const points = [win.points, south.points, west.points, north.points];
    const { transfers, money } = settle(points, 0, 0, R);
    checkAll(points, transfers, money);
    const f = (from: number, to: number) => xferMath(transfers.find((x) => x.from === from && x.to === to)!, points, R);
    expect(f(1, 0)).toMatchObject({ kind: 'win', liezi: false, toPts: 130, div: 10, exact: 13, core: 13, money: 13 });
    expect(f(1, 2)).toMatchObject({ kind: 'diff', toPts: 40, fromPts: 10, base: 30, div: 20, exact: 1.5, core: 2 });
    expect(f(3, 2)).toMatchObject({ toPts: 40, fromPts: 0, base: 40, div: 20, exact: 2, core: 2 });
    expect(f(3, 1)).toMatchObject({ toPts: 10, fromPts: 0, base: 10, div: 20, exact: 0.5, core: 1 });
    expect(num(f(3, 1).exact)).toBe('0.5');
    expect(num(0.5)).toBe('0.5');
  });

  it('例 2：南家胡 104 → 110；庄 → 南 110 ÷ 10 = 11，西 → 南 110 ÷ 20 = 5.5 → 6；庄 → 西 (20 − 10) ÷ 10 = 1（有庄家）', () => {
    const win = scoreWinner({
      seatWind: SOUTH, deKind: K('5m'), flowerKind: WHITE,
      melds: [{ type: 'peng', kind: K('2z') }, { type: 'peng', kind: K('7s') }], flowers: 0,
      handKinds: k('111s 24s 567s 99s'), wilds: 1, winTile: K('9s'),
      selfDraw: false, robKong: false, kongBloom: false, lastTile: false,
    }, R);
    const east = scoreLoser({ seatWind: EAST, melds: [{ type: 'peng', kind: K('9p') }], flowers: 0, handKinds: k('1357m 2468s 1357p 4z') }, R);
    const west = scoreLoser({ seatWind: WEST, melds: [], flowers: 0, handKinds: k('333z 1357m 2468s 135p') }, R);
    const north = scoreLoser({ seatWind: NORTH, melds: [], flowers: 0, handKinds: k('13579m 2468s 13579p 12z') }, R);
    expect([west.hu, west.fan, west.raw, west.points]).toEqual([8, 1, 16, 20]);
    const points = [east.points, win.points, west.points, north.points];
    const { transfers, money } = settle(points, 1, 0, R);
    checkAll(points, transfers, money);
    const f = (from: number, to: number) => xferMath(transfers.find((x) => x.from === from && x.to === to)!, points, R);
    expect(f(0, 1)).toMatchObject({ liezi: false, toPts: 110, div: 10, exact: 11, core: 11, money: 11 });
    expect(f(2, 1)).toMatchObject({ liezi: false, toPts: 110, div: 20, exact: 5.5, core: 6, money: 6 });
    expect(f(0, 2)).toMatchObject({ kind: 'diff', toPts: 20, fromPts: 10, base: 10, div: 10, core: 1 });
    expect(f(3, 0)).toMatchObject({ toPts: 10, fromPts: 0, div: 10, core: 1 });
    expect(f(3, 2)).toMatchObject({ toPts: 20, fromPts: 0, div: 20, core: 1 });
    expect(money).toEqual([-11, 23, -4, -8]);
    // 闲家付闲家胡家照样减半
    const p50 = [10, 50, 20, 0];
    const s50 = settle(p50, 1, 0, R);
    checkAll(p50, s50.transfers, s50.money);
    const x21 = xferMath(s50.transfers.find((x) => x.from === 2 && x.to === 1)!, p50, R);
    expect(x21).toMatchObject({ toPts: 50, div: 20, exact: 2.5, core: 3 });
  });

  it('劣子：胡家劣子三家各 40；未胡家劣子收 40，两个劣子互不付（封顶 400）', () => {
    const points = [400, 400, 30, 400];
    const { transfers, money } = settle(points, 0, 0, R);
    checkAll(points, transfers, money);
    for (const x of transfers) expect(xferMath(x, points, R)).toMatchObject({ liezi: true, core: 40 });
    const p2 = [50, 400, 400, 20];
    const s2 = settle(p2, 0, 1, R);
    checkAll(p2, s2.transfers, s2.money);
    expect(s2.transfers.some((x) => x.from === 1 && x.to === 2 || x.from === 2 && x.to === 1)).toBe(false);
  });

  it('扔弹（连庄）：付胡家每笔另加扔弹；胡家牌点 0 时只付扔弹', () => {
    const points = [60, 10, 40, 0]; // 南付 60 ÷ 10 = 6 + 扔弹 15
    const { transfers } = settle(points, 0, 0, R);
    const x = { ...transfers.find((t) => t.from === 1 && t.kind === 'win')!, rengDan: 15 };
    x.money += 15;
    expect(xferMath(x, points, R)).toMatchObject({ core: 6, rengDan: 15, money: 21 });
    const only: Transfer & { rengDan: number } = { from: 2, to: 0, base: 0, half: false, liezi: false, money: 15, kind: 'win', rengDan: 15 };
    expect(xferMath(only, [0, 0, 0, 0], R)).toMatchObject({ core: 0, money: 15 });
  });

  it('旧结果（没有 div/toPts/fromPts）也能从四家牌点补出同样的式子', () => {
    const points = [130, 10, 40, 0];
    const { transfers } = settle(points, 0, 0, R);
    for (const x of transfers) {
      const { div: _d, toPts: _t, fromPts: _f, ...old } = x;
      expect(xferMath(old, points, R)).toEqual(xferMath(x, points, R));
    }
  });

  it('按别的除数（方案 B，pointDivisor = 1）存下的结果：照它自己存的 div 写式子，× 1、× ½，跟当时付的一样', () => {
    const points = [130, 10, 40, 0];
    const was = settle(points, 0, 0, { ...R, pointDivisor: 1 });
    expect(was.money).toEqual([390, -140, -95, -155]);
    checkAll(points, was.transfers, was.money); // 用现在的默认规则（pointDivisor = 10）读这份结果
    expect(xferMath(was.transfers[0], points, R)).toMatchObject({ liezi: false, div: 1, core: 130 });
    const p4 = [400, 10, 40, 0], cap = settle(p4, 0, 0, { ...R, pointDivisor: 1 });
    expect(xferMath(cap.transfers[0], p4, R)).toMatchObject({ liezi: true, div: 1, core: 400, money: 400 });
  });

  // 13 张版、无赖子版各挑一局真打出来的胡牌，再扫一批种子：四种组合每一笔都对
  const variants: [string, 13 | 16, boolean][] = [['16 张', 16, true], ['13 张', 13, true], ['无赖子', 16, false], ['13 张无赖子', 13, false]];
  for (const [name, v, w] of variants) {
    it(`${name}：电脑整局打完的每一局，式子逐笔和 settle 一样`, () => {
      const cfg = rulesFor(v, undefined, w);
      let wins = 0, diffs = 0, halves = 0;
      for (let seed = 1; seed <= 120; seed++) {
        const g = newGame(seed % 4, mulberry32(seed * 7 + v), cfg);
        const r = play(g);
        if (r.type !== 'win') continue;
        wins++;
        const points = r.players!.map((p) => p.score.points);
        checkAll(points, r.transfers, r.money, cfg);
        diffs += r.transfers.filter((x) => x.kind === 'diff').length;
        halves += r.transfers.filter((x) => x.half && x.base % 20 !== 0).length;
        // 每家牌点的明细：胡数 = 各项胡数之和、番数 = 各项番数之和、hu × 2^fan = raw
        for (const p of r.players!) {
          const sc = p.score;
          if (sc.items[0]?.k === 'manguan') continue;
          expect(sc.items.reduce((a, i) => a + (i.hu ?? 0), 0)).toBe(sc.hu);
          expect(sc.items.reduce((a, i) => a + (i.fan ?? 0), 0)).toBe(sc.fan);
          expect(sc.raw).toBe(sc.hu * 2 ** sc.fan);
        }
        if (!w) for (const p of r.players!) expect(p.score.items.some((i) => i.k === 'wilds' && i.n)).toBe(false);
      }
      expect(wins).toBeGreaterThan(20);
      expect(diffs).toBeGreaterThan(5);
      expect(halves).toBeGreaterThan(0); // 真碰到过两个闲家之间减半成 5 的单数倍（15、25）
    });
  }
});

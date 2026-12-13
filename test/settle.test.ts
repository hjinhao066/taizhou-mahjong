import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES as R } from '../src/engine/config';
import { scoreLoser, scoreWinner } from '../src/engine/score';
import { settle } from '../src/engine/settle';
import { parseKinds, EAST, SOUTH, WEST, NORTH, WHITE } from '../src/engine/tiles';

const k = (s: string) => parseKinds(s);
const K = (s: string) => k(s)[0];

describe('RULES 5.4 结算', () => {
  it('原例：闲家 A 胡 30，B 20、C 10、庄 D 0（牌点流向与表一致）', () => {
    // 座位：A=1 B=2 C=3 D=0（庄）
    const pts = [0, 30, 20, 10];
    const { transfers, money } = settle(pts, 1, 0, R);
    const pointFlow = [0, 0, 0, 0];
    for (const t of transfers) {
      const p = t.liezi ? R.capPoints! : t.half ? t.base / 2 : t.base;
      pointFlow[t.from] -= p; pointFlow[t.to] += p;
    }
    expect(pointFlow).toEqual([-60, 60, 10, -10]);
    // 钱：每笔 ÷10（闲闲 ÷20），进位
    expect(money).toEqual([-6, 7, 1, -2]);
    expect(money.reduce((a, b) => a + b)).toBe(0);
  });

  it('例 1：庄家自摸 32 胡 2 番 = 128 → 130，南 10、西 40、北 0 → 庄 +39 南 −14 西 −9 北 −16', () => {
    const de = K('7m');
    const win = scoreWinner({
      seatWind: EAST, deKind: de, flowerKind: WHITE,
      melds: [{ type: 'peng', kind: K('5z') }, { type: 'peng', kind: K('3s') }], flowers: 1,
      handKinds: k('999m 456p 24s 88p'), wilds: 1, winTile: K('5p'),
      selfDraw: true, robKong: false, kongBloom: false, lastTile: false,
    }, R);
    expect(win.hu).toBe(32);
    expect(win.fan).toBe(2);
    expect(win.points).toBe(130); // 没到 400 封顶，进位 130
    expect(win.liezi).toBe(false);
    const south = scoreLoser({ seatWind: SOUTH, melds: [{ type: 'peng', kind: K('1z') }], flowers: 0, handKinds: k('555p 1357m 269s 13p 4z') }, R);
    const west = scoreLoser({ seatWind: WEST, melds: [{ type: 'peng', kind: K('6z') }, { type: 'agang', kind: K('2m') }], flowers: 0, handKinds: k('13579m 2468s 1p') }, R);
    const north = scoreLoser({ seatWind: NORTH, melds: [], flowers: 0, handKinds: k('13579m 2468s 13579p 12z') }, R);
    expect([south.points, west.points, north.points]).toEqual([10, 40, 0]);
    const { money } = settle([win.points, south.points, west.points, north.points], 0, 0, R);
    // 三家各付 130 ÷ 10 = 13；闲家互算 南→西 30 ÷ 20 → 2、北→西 40 ÷ 20 = 2、北→南 10 ÷ 20 → 1
    expect(money).toEqual([39, -14, -9, -16]);
  });

  it('例 2：南家点炮胡 26 胡 2 番 = 104 → 110，庄 10、西 20、北 0 → 南 +23 庄 −11 西 −4 北 −8', () => {
    const de = K('5m');
    const win = scoreWinner({
      seatWind: SOUTH, deKind: de, flowerKind: WHITE,
      melds: [{ type: 'peng', kind: K('2z') }, { type: 'peng', kind: K('7s') }], flowers: 0,
      handKinds: k('111s 24s 567s 99s'), wilds: 1, winTile: K('9s'),
      selfDraw: false, robKong: false, kongBloom: false, lastTile: false,
    }, R);
    expect(win.hu).toBe(26);
    expect(win.fan).toBe(2); // RULES v2：混一色 1 番（原 2 番）+ 1 番
    expect(win.points).toBe(110); // 没到 400 封顶，进位 110
    expect(win.liezi).toBe(false);
    const east = scoreLoser({ seatWind: EAST, melds: [{ type: 'peng', kind: K('9p') }], flowers: 0, handKinds: k('1357m 2468s 1357p 4z') }, R);
    const west = scoreLoser({ seatWind: WEST, melds: [], flowers: 0, handKinds: k('333z 1357m 2468s 135p') }, R);
    const north = scoreLoser({ seatWind: NORTH, melds: [], flowers: 0, handKinds: k('13579m 2468s 13579p 12z') }, R);
    expect([east.points, west.points, north.points]).toEqual([10, 20, 0]);
    const { money } = settle([east.points, win.points, west.points, north.points], 1, 0, R);
    // 庄→南 110 ÷ 10 = 11，西、北→南 110 ÷ 20 → 6；庄→西 1、北→庄 1、北→西 20 ÷ 20 = 1
    expect(money).toEqual([-11, 23, -4, -8]);
  });

  it('胡家劣子：三家各付 40，闲家也不减半', () => {
    const { money, transfers } = settle([0, 400, 0, 0], 1, 0, R);
    expect(money).toEqual([-40, 120, -40, -40]);
    expect(transfers.every((t) => t.money === 40)).toBe(true);
  });

  it('未胡家劣子：其他未胡家各付 40；两个劣子之间不付', () => {
    // 庄 0 胡 50；1、2 都是劣子；3 是 30
    const { transfers, money } = settle([50, 400, 400, 30], 0, 0, R);
    expect(transfers.find((t) => t.from === 1 && t.to === 2)).toBeUndefined();
    expect(transfers.find((t) => t.from === 2 && t.to === 1)).toBeUndefined();
    expect(transfers.filter((t) => t.from === 3 && t.kind === 'diff').map((t) => t.money)).toEqual([40, 40]);
    expect(money.reduce((a, b) => a + b)).toBe(0);
  });

  it('未胡家手里 3 张得也算钱：8 胡 2 番；其他未胡家要跟他互算（老大 12-12）', () => {
    // 庄家（东）输了，手里 3 张得、别的都没有：8 × 4 = 32 → 40
    const dealer = scoreLoser({ seatWind: EAST, melds: [], flowers: 0, handKinds: k('1357m 2468s'), wilds: 3 }, R);
    expect(dealer.hu).toBe(8);
    expect(dealer.fan).toBe(2);
    expect(dealer.points).toBe(40);
    // 2 张得不算
    expect(scoreLoser({ seatWind: EAST, melds: [], flowers: 0, handKinds: k('1357m'), wilds: 2 }, R).points).toBe(0);
    // 南家胡 100；庄 40；西、北 0 → 西、北 各付庄家 40 ÷ 10 = 4（跟庄家有关不减半）
    const { transfers } = settle([40, 100, 0, 0], 1, 0, R);
    const toDealer = transfers.filter((t) => t.to === 0);
    expect(toDealer.map((t) => t.from).sort()).toEqual([2, 3]);
    expect(toDealer.map((t) => t.money)).toEqual([4, 4]);
  });

  it('流局不算钱', () => {
    expect(settle([0, 0, 0, 0], null, 0, R).money).toEqual([0, 0, 0, 0]);
  });

  it('牌点进位到整十（356 → 360），封顶 400', async () => {
    const { roundPoints } = await import('../src/engine/score');
    expect(roundPoints(356, R)).toEqual({ points: 360, liezi: false });
    expect(roundPoints(132, R)).toEqual({ points: 140, liezi: false });
    expect(roundPoints(130, R)).toEqual({ points: 130, liezi: false });
    expect(roundPoints(391, R)).toEqual({ points: 400, liezi: true });
    expect(roundPoints(9999, R)).toEqual({ points: 400, liezi: true });
  });
});

// RULES v2（老大 12-13）：混一色 1 番、清一色 3 番、碰碰胡加 2 胡、封顶 400 ÷ 10（config.capPoints / pointDivisor，可切方案 B：100、不除）、
// 13 张版白板顶替得原来那张牌（含清一色例外、得是白板、无赖子版白板当字牌）、规则深链接
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, rulesFor, capOf, divOf } from '../src/engine/config';
import { roundPoints, scoreLoser, scoreWinner, type WinInput } from '../src/engine/score';
import { settle } from '../src/engine/settle';
import { act, canHuWith, kindAs, newGame, whiteAsFor } from '../src/engine/game';
import { waitKinds } from '../src/engine/waits';
import { mulberry32, EAST, SOUTH, WEST, NORTH, RED, GREEN, WHITE } from '../src/engine/tiles';
import { rulesLink } from '../src/client/deeplink';

const R = DEFAULT_RULES;
const R13 = rulesFor(13);
const win = (o: Partial<WinInput>): WinInput => ({
  seatWind: EAST, deKind: -1, flowerKind: WHITE, melds: [], flowers: 0, handKinds: [], wilds: 0,
  winTile: null, selfDraw: false, robKong: false, kongBloom: false, lastTile: false, ...o,
});
const has = (s: { items: { k?: string }[] }, k: string) => s.items.some((i) => i.k === k);

describe('RULES.md 5.4 例 1：庄家自摸（封顶 400、牌点 ÷ 10）', () => {
  it('胡数、番数、牌点、钱、净输赢全对', () => {
    // 东家庄：碰红中、碰三条、暗刻九万、四六万嵌五万自摸、一二筒 + 得（当三筒）、七条将；亮 1 张白板；得是六筒（手里 1 张，不加番）
    const dealer = scoreWinner(win({
      seatWind: EAST, deKind: 23, melds: [{ type: 'peng', kind: RED }, { type: 'peng', kind: 11 }], flowers: 1,
      handKinds: [8, 8, 8, 3, 4, 5, 18, 19, 15, 15], wilds: 1, winTile: 4, selfDraw: true,
    }), R);
    // RULES v2（master 231cbc4）：封顶 400，32 × 4 = 128 进位 130，不是劣子
    expect([dealer.hu, dealer.fan, dealer.raw, dealer.points, dealer.liezi]).toEqual([32, 2, 128, 130, false]);
    const south = scoreLoser({ seatWind: SOUTH, melds: [{ type: 'peng', kind: EAST }], flowers: 0, handKinds: [22, 22, 22, 0, 1, 9] }, R);
    expect([south.hu, south.fan, south.points]).toEqual([8, 0, 10]);
    const west = scoreLoser({ seatWind: WEST, melds: [{ type: 'peng', kind: GREEN }, { type: 'agang', kind: 1 }], flowers: 0, handKinds: [0, 2, 10] }, R);
    expect([west.hu, west.fan, west.points]).toEqual([20, 1, 40]);
    const north = scoreLoser({ seatWind: NORTH, melds: [], flowers: 0, handKinds: [0, 3, 6, 9, 12] }, R);
    expect(north.points).toBe(0);
    const { money, transfers } = settle([130, 10, 40, 0], 0, 0, R);
    const pay = (f: number, t: number) => transfers.find((x) => x.from === f && x.to === t)?.money;
    // 130 ÷ 10 = 13 各付庄家；闲家之间 ÷ 20：南→西 30 ÷ 20 = 1.5 → 2，北→西 40 ÷ 20 = 2，北→南 10 ÷ 20 = 0.5 → 1
    expect([pay(1, 0), pay(2, 0), pay(3, 0)]).toEqual([13, 13, 13]);
    expect([pay(1, 2), pay(3, 2), pay(3, 1)]).toEqual([2, 2, 1]);
    expect(money).toEqual([39, -14, -9, -16]);
  });
});

describe('RULES.md 5.4 例 2：南家点炮胡（混一色 1 番）', () => {
  it('胡数、番数、牌点、钱、净输赢全对', () => {
    // 南家：碰南风、碰七条、暗刻一条、二三四条、五六条 + 得（得是一万，不还原）、八条单吊
    const south = scoreWinner(win({
      seatWind: SOUTH, deKind: 0, melds: [{ type: 'peng', kind: SOUTH }, { type: 'peng', kind: 15 }],
      handKinds: [9, 9, 9, 10, 11, 12, 13, 14, 16, 16], wilds: 1, winTile: 16,
    }), R);
    // RULES v2（master 231cbc4）：26 × 4 = 104，没到 400 封顶，进位成 110
    expect([south.hu, south.fan, south.raw, south.points, south.liezi]).toEqual([26, 2, 104, 110, false]);
    expect(south.items.find((i) => i.k === 'mixed')?.fan).toBe(1);
    const dealer = scoreLoser({ seatWind: EAST, melds: [{ type: 'peng', kind: 26 }], flowers: 0, handKinds: [0, 3, 6, 10, 13] }, R);
    expect(dealer.points).toBe(10);
    const west = scoreLoser({ seatWind: WEST, melds: [], flowers: 0, handKinds: [WEST, WEST, WEST, 0, 4, 8] }, R);
    expect([west.hu, west.fan, west.raw, west.points]).toEqual([8, 1, 16, 20]);
    const { money, transfers } = settle([10, 110, 20, 0], 1, 0, R);
    const pay = (f: number, t: number) => transfers.find((x) => x.from === f && x.to === t)?.money;
    // 庄→南 110 ÷ 10 = 11；西、北→南 110 ÷ 20 = 5.5 → 6；庄→西 10 ÷ 10 = 1、北→庄 10 ÷ 10 = 1、北→西 20 ÷ 20 = 1
    expect([pay(0, 1), pay(2, 1), pay(3, 1)]).toEqual([11, 6, 6]);
    expect([pay(0, 2), pay(3, 0), pay(3, 2)]).toEqual([1, 1, 1]);
    expect(money).toEqual([-11, 23, -4, -8]);
  });
});

describe('v2 番数、碰碰胡、封顶', () => {
  it('清一色 3 番、混一色 1 番', () => {
    expect(R.fan.pureSuit).toBe(3);
    expect(R.fan.mixedSuit).toBe(1);
  });
  it('碰碰胡：胡家加 2 胡，不加番', () => {
    const s = scoreWinner(win({ handKinds: [0, 0, 0, 10, 10, 10, 20, 20, 20, 3, 3, 3, 13, 13, 13, 25, 25], deKind: 30, winTile: 25 }), R);
    const it = s.items.find((i) => i.k === 'allPungs')!;
    expect(it.hu).toBe(2);
    expect(it.fan ?? 0).toBe(0);
  });
  it('上线时正在打的那局：存档里的旧规则没有 hu.allPungs（旧版在 fan 里），碰碰胡照样加 2 胡、不出 NaN', () => {
    const old: any = structuredClone(R);
    delete old.hu.allPungs; old.fan.allPungs = 2; delete old.capPoints; delete old.whiteIsFlower; old.cap = 400;
    const s = scoreWinner(win({ handKinds: [0, 0, 0, 10, 10, 10, 20, 20, 20, 3, 3, 3, 13, 13, 13, 25, 25], deKind: 30, winTile: 25 }), old);
    expect(s.items.find((i) => i.k === 'allPungs')!.hu).toBe(2);
    expect(Number.isFinite(s.hu)).toBe(true);
    expect(capOf(old)).toBe(400);
  });
  it('旧存档规则（有 moneyDivisor: 10、没有 pointDivisor）按默认 pointDivisor = 10 算', () => {
    const old: any = structuredClone(R);
    delete old.pointDivisor; old.moneyDivisor = 10;
    expect(divOf(old)).toBe(10);
    expect(settle([130, 10, 40, 0], 0, 0, old).money).toEqual([39, -14, -9, -16]);
  });
  it('默认：封顶 400、pointDivisor 10、扔弹每连庄 5', () => {
    expect(capOf(R)).toBe(400);
    expect(divOf(R)).toBe(10);
    expect(R.rengDanStep).toBe(5);
    expect(roundPoints(91, R)).toEqual({ points: 100, liezi: false });
    expect(roundPoints(356, R)).toEqual({ points: 360, liezi: false });
    expect(roundPoints(391, R)).toEqual({ points: 400, liezi: true });
    // 劣子 400 ÷ 10 = 40，闲家之间也不减半
    expect(settle([0, 400, 0, 0], 1, 0, R).money).toEqual([-40, 120, -40, -40]);
  });
  it('待定方案 B（RULES.md 5.4）：capPoints 100、pointDivisor 1 照样能用', () => {
    const B = { ...R, capPoints: 100, pointDivisor: 1 };
    expect(capOf(B)).toBe(100);
    expect(divOf(B)).toBe(1);
    expect(roundPoints(91, B)).toEqual({ points: 100, liezi: true });
    expect(roundPoints(90, B)).toEqual({ points: 90, liezi: false });
    // 例 1：庄 128 封顶 100，各付 100；南→西 30 × ½ = 15，北→西 40 × ½ = 20，北→南 10 × ½ = 5
    expect(settle([100, 10, 40, 0], 0, 0, B).money).toEqual([300, -110, -65, -125]);
    // 例 2：南 104 封顶 100，劣子不减半各付 100；庄→西 10、北→庄 10、北→西 20 × ½ = 10
    expect(settle([10, 100, 20, 0], 1, 0, B).money).toEqual([-100, 300, -80, -120]);
  });
});

describe('13 张版白板顶替得原来那张牌', () => {
  it('配置随张数自动：16 张白板当花，13 张不当', () => {
    expect(rulesFor(16).whiteIsFlower).not.toBe(false);
    expect(R13.whiteIsFlower).toBe(false);
    expect(whiteAsFor(R13, 4)).toBe(4);
    expect(whiteAsFor(R13, WHITE)).toBe(-1); // 得是白板：剩下 3 张白板是得，没有顶替
    expect(whiteAsFor(rulesFor(13, R, false), -1)).toBe(-1); // 无赖子
    expect(whiteAsFor(R, 4)).toBe(-1); // 16 张版
  });
  it('13 张版开局：没有花、没有满贯；白板当得那张', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const g = newGame(seed % 4, mulberry32(seed), R13);
      expect(g.p.every((p) => p.flowers.length === 0)).toBe(true);
      expect(g.result?.how).not.toBe('manguan');
      expect(g.whiteAs).toBe(g.deKind === WHITE ? -1 : g.deKind);
      expect(g.flowerKind).toBe(-1);
    }
    const nw = newGame(0, mulberry32(3), rulesFor(13, R, false));
    expect(nw.flowerKind).toBe(-1);
    expect(nw.p.every((p) => p.flowers.length === 0)).toBe(true);
  });
  it('16 张版照旧：白板当花（得是白板时红中当花）', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = newGame(0, mulberry32(seed), R);
      expect(g.flowerKind).toBe(g.deKind === WHITE ? RED : WHITE);
      expect(g.whiteAs).toBe(-1);
    }
  });

  /** 得是五万（kind 4），白板（id 132–135）都当五万 */
  const setup = () => {
    const g = newGame(0, mulberry32(7), R13);
    g.deKind = 4; g.deTile = 16; g.whiteAs = 4; g.flowerKind = -1;
    g.turn = 0; g.phase = 'play'; g.drawn = -1; g.firstTurn = false;
    for (const p of g.p) { p.melds = []; p.flowers = []; p.discards = []; p.noHu = false; p.noPeng = []; p.chiBan = -1; }
    return g;
  };
  it('kindAs：白板当五万，真五万还是得', () => {
    const g = setup();
    expect(kindAs(g, 132)).toBe(4);
    expect(kindAs(g, 17)).toBe(4);
    expect(kindAs(g, 0)).toBe(0);
  });
  it('白板和四万能吃六万（组顺子）', () => {
    const g = setup();
    g.p[0].hand = [20, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88]; // 打六万（id 20）
    g.p[1].hand = [12, 132, 100, 104, 108, 112, 116, 120, 124, 128, 101, 105, 109];
    g.p[2].hand = [1, 5, 9, 13, 21, 25, 29, 33, 37, 41, 45, 49, 53];
    g.p[3].hand = [2, 6, 10, 14, 22, 26, 30, 34, 38, 42, 46, 50, 54];
    expect(act(g, 0, { type: 'discard', tile: 20 })).toBeNull();
    expect(g.claims[1]?.chi.some((o) => o.includes(12) && o.includes(132))).toBe(true);
  });
  it('打出的白板（当五万）别人能碰；两张白板能碰', () => {
    const g = setup();
    g.p[0].hand = [134, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88];
    g.p[1].hand = [0, 4, 8, 100, 104, 108, 112, 116, 120, 124, 128, 101, 105];
    g.p[2].hand = [132, 133, 9, 13, 21, 25, 29, 33, 37, 41, 45, 49, 53];
    g.p[3].hand = [2, 6, 10, 14, 22, 26, 30, 34, 38, 42, 46, 50, 54];
    expect(act(g, 0, { type: 'discard', tile: 134 })).toBeNull();
    expect(g.claims[2]?.peng).toBe(true);
    expect(act(g, 2, { type: 'peng' })).toBeNull();
    expect(g.p[2].melds[0]).toMatchObject({ type: 'peng', kind: 4 });
  });
  it('白板做将能胡；听牌算白板当五万', () => {
    const g = setup();
    // 一二三条 四五六条 七八九条 一二三筒 + 白板白板（当五万做将）
    g.p[1].hand = [36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 132, 133];
    expect(canHuWith(g, 1, null)).toBe(true);
    // 少一张白板：等的是「五万」（摸白板），不是白板本身
    const w = waitKinds(g.p[1].hand.slice(0, 13), 4, -1, 4);
    expect(w).toContain(4);
    expect(w).not.toContain(WHITE);
  });
  it('清一色例外：白板做将只算混一色', () => {
    const s = scoreWinner(win({ handKinds: [0, 1, 2, 1, 2, 3, 5, 6, 7, 6, 7, 8, 4, 4], deKind: 4, flowerKind: -1, whiteAs: 4, winTile: 0 }), R13);
    expect(has(s, 'mixed')).toBe(true);
    expect(has(s, 'pure')).toBe(false);
  });
  it('清一色例外：白板做刻子只算混一色', () => {
    const s = scoreWinner(win({ handKinds: [4, 4, 4, 1, 2, 3, 1, 2, 3, 6, 7, 8, 0, 0], deKind: 4, flowerKind: -1, whiteAs: 4, winTile: 0 }), R13);
    expect(has(s, 'mixed')).toBe(true);
    expect(has(s, 'pure')).toBe(false);
  });
  it('清一色例外：碰白板（亮出的刻）只算混一色', () => {
    const s = scoreWinner(win({ melds: [{ type: 'peng', kind: 4 }], handKinds: [1, 2, 3, 1, 2, 3, 6, 7, 8, 0, 0], deKind: 4, flowerKind: -1, whiteAs: 4, winTile: 0 }), R13);
    expect(has(s, 'mixed')).toBe(true);
  });
  it('白板在顺子里照算清一色', () => {
    const s = scoreWinner(win({ handKinds: [0, 1, 2, 3, 4, 5, 3, 4, 5, 6, 7, 8, 1, 1], deKind: 4, flowerKind: -1, whiteAs: 4, winTile: 0 }), R13);
    expect(has(s, 'pure')).toBe(true);
    expect(s.items.find((i) => i.k === 'pure')?.fan).toBe(3);
  });
  it('13 张无赖子版：白板是普通字牌，刻 1 番、将 2 胡', () => {
    const C = rulesFor(13, R, false);
    const p = scoreWinner(win({ handKinds: [WHITE, WHITE, WHITE, 0, 1, 2, 10, 11, 12, 20, 21, 22, 5, 5], flowerKind: -1, winTile: 0 }), C);
    expect(p.items.find((i) => i.k === 'pung:concealed' && i.t === WHITE)?.fan).toBe(1);
    const q = scoreWinner(win({ handKinds: [3, 3, 3, 0, 1, 2, 10, 11, 12, 20, 21, 22, WHITE, WHITE], flowerKind: -1, winTile: 0 }), C);
    expect(q.items.find((i) => i.k === 'pair' && i.t === WHITE)?.hu).toBe(2);
    expect(scoreLoser({ seatWind: SOUTH, melds: [{ type: 'peng', kind: WHITE }], flowers: 0, handKinds: [] }, C).fan).toBe(1);
  });
  it('16 张版白板刻子不加番（白板是花，不会进手）', () => {
    expect(scoreLoser({ seatWind: SOUTH, melds: [{ type: 'peng', kind: WHITE }], flowers: 0, handKinds: [] }, R).fan).toBe(0);
  });
});

describe('规则深链接', () => {
  it('?rules=score、#rules-score 打开算分；?rules=1 打开规则', () => {
    expect(rulesLink('?rules=score', '')).toBe('score');
    expect(rulesLink('?lang=en&rules=score', '')).toBe('score');
    expect(rulesLink('', '#rules-score')).toBe('score');
    expect(rulesLink('?rules=1', '')).toBe('top');
    expect(rulesLink('', '#rules')).toBe('top');
    expect(rulesLink('?room=12345', '')).toBeNull();
    expect(rulesLink('', '')).toBeNull();
  });
});

describe('找虫 12-13：13 张有得、得是白板时，得还原成白板的刻子不算中发番', () => {
  it('和 16 张同一手牌的番数一样，没有「中发」那一条', () => {
    // 1–3 万、1–3 条、1–3 筒、四万将 + 3 张得（得是白板，凑成白板刻子最划算）
    const base = { handKinds: [0, 1, 2, 9, 10, 11, 18, 19, 20, 3, 3], wilds: 3, deKind: WHITE, winTile: 0 };
    const s13 = scoreWinner(win({ ...base, flowerKind: -1, whiteAs: -1 }), R13);
    const s16 = scoreWinner(win({ ...base, flowerKind: RED }), R);
    expect(s13.items.some((i: any) => i.why === 'dragon')).toBe(false);
    expect(s13.fan).toBe(s16.fan);
  });
  it('13 张无赖子版：白板刻子照样是中发番', () => {
    const s = scoreWinner(win({ handKinds: [WHITE, WHITE, WHITE, 0, 1, 2, 9, 10, 11, 18, 19, 20, 3, 3], deKind: -1, flowerKind: -1, whiteAs: -1, winTile: 3 }), rulesFor(13, R, false));
    expect(s.items.some((i: any) => i.why === 'dragon')).toBe(true);
  });
});

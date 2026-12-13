// 连庄和扔弹（RULES.md 5.6，老大 12-12 定：每连庄一次扔弹 +5，不做翻倍）
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, rulesFor } from '../src/engine/config';
import { act, legal, newGame, type Game } from '../src/engine/game';
import { settle } from '../src/engine/settle';
import { applyStreak, nextStreak, rengDanOf } from '../src/engine/streak';
import { decide } from '../src/engine/ai';
import { mulberry32 } from '../src/engine/tiles';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** 造一份「胡了」的结算：牌点直接给，走真的 settle */
function winResult(points: number[], winner: number, dealer: number, cfg = DEFAULT_RULES): any {
  const st = settle(points, winner, dealer, cfg);
  return {
    type: 'win', winner, how: 'zimo', from: null, winTile: -1,
    players: points.map((p) => ({ score: { hu: 0, fan: 0, items: [], raw: p, points: p, liezi: p >= cfg.capPoints! }, hand: [], melds: [], flowers: [] })),
    transfers: st.transfers, money: st.money, nextDealer: winner === dealer ? dealer : (dealer + 1) % 4,
  };
}
const drawResult = (dealer: number): any => ({ type: 'draw', winner: null, how: null, from: null, winTile: -1, players: null, transfers: [], money: [0, 0, 0, 0], nextDealer: (dealer + 1) % 4 });
const winPaid = (r: any, from: number) => r.transfers.filter((t: any) => t.kind === 'win' && t.from === from).reduce((a: number, t: any) => a + t.money, 0);

describe('扔弹 = rengDanStep × n', () => {
  it('默认每连庄一次加 5；rengDanStep = 0 关掉', () => {
    expect(DEFAULT_RULES.rengDanStep).toBe(5);
    expect(rengDanOf(0, DEFAULT_RULES)).toBe(0);
    expect(rengDanOf(3, DEFAULT_RULES)).toBe(15);
    expect(rengDanOf(4, DEFAULT_RULES)).toBe(20);
    expect(rengDanOf(3, { ...DEFAULT_RULES, rengDanStep: 0 })).toBe(0);
  });
  it('坏数（负数、小数、NaN、缺字段）不会算出负的或小数的扔弹', () => {
    expect(rengDanOf(-2, DEFAULT_RULES)).toBe(0);
    expect(rengDanOf(Number.NaN, DEFAULT_RULES)).toBe(0);
    expect(rengDanOf(2.7, DEFAULT_RULES)).toBe(10);
    expect(rengDanOf(3, { ...DEFAULT_RULES, rengDanStep: -5 })).toBe(0);
    expect(rengDanOf(3, { ...DEFAULT_RULES, rengDanStep: undefined as any })).toBe(0);
  });
  it('13 张版、无赖子版都带着扔弹', () => {
    expect(rulesFor(13).rengDanStep).toBe(5);
    expect(rulesFor(16, DEFAULT_RULES, false).rengDanStep).toBe(5);
    expect(rulesFor(13, DEFAULT_RULES, false).rengDanStep).toBe(5);
  });
});

describe('RULES 5.6 例子：东家连庄 3 把，第 4 把 n = 3、扔弹 15', () => {
  // 牌点照 5.4 例 2（RULES v2：南家 104 → 110，没到 400 封顶；庄 10，西 20，北 0）
  it('南家胡：庄家付全额 + 15，西、北各付半额 + 15；东家下庄 n 清零', () => {
    const pts = [10, 110, 20, 0];
    const base = winResult(pts, 1, 0);
    const r = clone(base);
    const note = applyStreak(r, 0, 3, DEFAULT_RULES);
    // 庄家 110 ÷ 10 = 11，西、北 110 ÷ 20 = 5.5 → 6；再加扔弹 15
    expect(winPaid(r, 0)).toBe(11 + 15);
    expect(winPaid(r, 2)).toBe(6 + 15);
    expect(winPaid(r, 3)).toBe(6 + 15);
    // 未胡家之间不加
    expect(r.transfers.filter((t: any) => t.kind === 'diff')).toEqual(base.transfers.filter((t: any) => t.kind === 'diff'));
    expect(r.money).toEqual([base.money[0] - 15, base.money[1] + 45, base.money[2] - 15, base.money[3] - 15]);
    expect(r.money.reduce((a: number, b: number) => a + b, 0)).toBe(0);
    expect(r.rengDan).toBe(15);
    expect(note).toMatchObject({ before: 3, after: 0, broken: true, rengDan: 15, dealer: 0 });
    expect(nextStreak(3, r, 0)).toBe(0);
  });
  it('庄家又胡：三家各付全额 + 15，n 变成 4，下一把扔弹 20', () => {
    const pts = [130, 10, 40, 0]; // 例 1：128 → 130
    const base = winResult(pts, 0, 0);
    const r = clone(base);
    const note = applyStreak(r, 0, 3, DEFAULT_RULES);
    for (const s of [1, 2, 3]) expect(winPaid(r, s)).toBe(13 + 15);
    expect(r.money[0]).toBe(base.money[0] + 45);
    expect(note).toMatchObject({ before: 3, after: 4, broken: false, rengDan: 15 });
    expect(rengDanOf(note.after, DEFAULT_RULES)).toBe(20);
  });
  it('劣子封顶的 40 也加扔弹', () => {
    // 封顶 400 → 劣子 400 ÷ 10 = 40；n = 2 扔弹 10
    const r = winResult([0, 400, 10, 0], 1, 0);
    applyStreak(r, 0, 2, DEFAULT_RULES);
    for (const s of [0, 2, 3]) expect(winPaid(r, s)).toBe(40 + 10);
  });
  it('每一笔付给胡家的钱都记着其中扔弹多少（结算页单列）', () => {
    const r = winResult([10, 210, 20, 0], 1, 0);
    applyStreak(r, 0, 3, DEFAULT_RULES);
    for (const t of r.transfers) expect(t.rengDan ?? 0).toBe(t.kind === 'win' ? 15 : 0);
  });
});

describe('连庄数 n 怎么变', () => {
  it('庄家胡 +1；闲家胡、流局都清零', () => {
    expect(nextStreak(0, winResult([130, 10, 40, 0], 0, 0), 0)).toBe(1);
    expect(nextStreak(5, winResult([130, 10, 40, 0], 0, 0), 0)).toBe(6);
    expect(nextStreak(5, winResult([10, 210, 20, 0], 1, 0), 0)).toBe(0);
    expect(nextStreak(5, drawResult(0), 0)).toBe(0);
  });
  it('流局：没有钱要付，不加扔弹，n 清零，不算破庄（没人胡）', () => {
    const r = drawResult(2);
    const note = applyStreak(r, 2, 4, DEFAULT_RULES);
    expect(r.transfers).toEqual([]);
    expect(r.money).toEqual([0, 0, 0, 0]);
    expect(note).toMatchObject({ before: 4, after: 0, broken: false });
  });
  it('同一份结算重复套用不会加两次扔弹', () => {
    const r = winResult([10, 210, 20, 0], 1, 0);
    applyStreak(r, 0, 3, DEFAULT_RULES);
    const once = clone(r);
    applyStreak(r, 0, 3, DEFAULT_RULES);
    expect(r).toEqual(once);
  });
});

/** 用规则电脑打完一局（会吃碰杠胡，胡牌局才够多） */
function playOut(seed: number, rules = DEFAULT_RULES): Game {
  const rnd = mulberry32(seed);
  const g = newGame(seed % 4, rnd, rules);
  for (let i = 0; i < 5000 && g.phase !== 'over'; i++) {
    let moved = false;
    for (let s = 0; s < 4; s++) {
      if ((g.phase as string) === 'over') break;
      const a = decide(g, s);
      if (a && act(g, s, a) === null) moved = true;
    }
    if (!moved) break;
  }
  void legal;
  return g;
}

describe('rengDanStep = 0：结算和改动前逐一相同', () => {
  it('300 局随机牌（16/13 张、有无得），n 从 0 到 9，转账、钱、牌点都不变', () => {
    let wins = 0;
    const variants = [rulesFor(16), rulesFor(13), rulesFor(16, DEFAULT_RULES, false), rulesFor(13, DEFAULT_RULES, false)];
    for (let seed = 1; seed <= 300; seed++) {
      const rules = { ...variants[seed % 4], rengDanStep: 0 };
      const g = playOut(seed, rules);
      expect(g.phase).toBe('over');
      const r = g.result!;
      if (r.type === 'win') wins++;
      const before = clone(r);
      applyStreak(r, g.dealer, seed % 10, rules);
      const { streak: _s, ...after } = r as any;
      expect(after).toEqual(before);
    }
    expect(wins).toBeGreaterThan(50);
  });
  it('默认 5 但 n = 0（刚上庄）：一样不变', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const g = playOut(seed);
      const before = clone(g.result!);
      applyStreak(g.result!, g.dealer, 0, DEFAULT_RULES);
      const { streak: _s, ...after } = g.result as any;
      expect(after).toEqual(before);
    }
  });
  it('n = 2 的随机局：每个未胡家正好多付 10，四家合计仍是 0', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const g = playOut(seed, seed % 2 ? rulesFor(13) : DEFAULT_RULES);
      const r = g.result!;
      if (r.type !== 'win') continue;
      const before = clone(r);
      applyStreak(r, g.dealer, 2, g.rules);
      for (let s = 0; s < 4; s++) {
        if (s === r.winner) expect(r.money[s]).toBe(before.money[s] + 30);
        else expect(r.money[s]).toBe(before.money[s] - 10);
      }
      expect(r.money.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});

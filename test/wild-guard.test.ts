// RULES §1（老大 12-12 定）：得（赖子）默认不能打出，只有能打的牌全是得时才放行；服务器硬拦；无赖子版不受影响
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, rulesFor } from '../src/engine/config';
import { act, legal, newGame } from '../src/engine/game';
import { decide } from '../src/engine/ai';
import { kindOf, mulberry32 } from '../src/engine/tiles';
import { Room } from '../src/server/room';
import { buildGame, fakeIO } from './helpers';

// 庄家（东）手里有两张得（9 万），de 翻 9 万
const HANDS = ['147m 258s 369p 1234z 99m 47p', '123m 456m 78m 123p 456p 9s 9p', '258m 369s 147p 1234z 2m 3s 5p', '369m 147s 258p 1234z 6m 1s 8p'];

describe('legal：得不在可打的牌里', () => {
  it('默认配置 canDiscardWild = false；手里的得不能打，别的牌都能打', () => {
    expect(DEFAULT_RULES.canDiscardWild).toBe(false);
    const g = buildGame({ hands: HANDS, de: '9m' });
    const wilds = g.p[0].hand.filter((t) => kindOf(t) === g.deKind);
    expect(wilds.length).toBe(2);
    const L = legal(g, 0);
    for (const w of wilds) expect(L.discard).not.toContain(w);
    expect(L.discard.length).toBe(g.p[0].hand.length - 2);
  });
  it('配置打开 canDiscardWild：得照样能打（原文规则）', () => {
    const g = buildGame({ hands: HANDS, de: '9m', rules: { ...DEFAULT_RULES, canDiscardWild: true } });
    expect(legal(g, 0).discard.length).toBe(g.p[0].hand.length);
  });
  it('能打的牌全是得：放行（手里只剩得）', () => {
    const g = buildGame({ hands: HANDS, de: '9m' });
    const wilds = g.p[0].hand.filter((t) => kindOf(t) === g.deKind);
    g.p[0].hand = wilds.slice();
    expect(legal(g, 0).discard.sort()).toEqual(wilds.sort());
    expect(act(g, 0, { type: 'discard', tile: wilds[0] })).toBeNull();
  });
  it('吃了以后同种牌不能打、剩下能打的只有得：得放行', () => {
    const g = buildGame({ hands: HANDS, de: '9m' });
    const wilds = g.p[0].hand.filter((t) => kindOf(t) === g.deKind);
    const ban = g.p[0].hand.find((t) => kindOf(t) === 0)!; // 一万
    g.p[0].hand = [...wilds, ban];
    (g.p[0] as any).chiBan = 0;
    expect(legal(g, 0).discard.sort()).toEqual(wilds.sort());
  });
  it('引擎直接打得：拒绝，返回 wildBan，手牌不变', () => {
    const g = buildGame({ hands: HANDS, de: '9m' });
    const w = g.p[0].hand.find((t) => kindOf(t) === g.deKind)!;
    const before = g.p[0].hand.slice();
    expect(act(g, 0, { type: 'discard', tile: w })).toBe('wildBan');
    expect(g.p[0].hand).toEqual(before);
    expect(g.turn).toBe(0);
  });
  it('13 张版也拦；无赖子版没有得，什么都能打', () => {
    const h13 = ['147m 258s 369p 1z 99m 47p', '123m 456m 78m 123p 9s 9p', '258m 369s 147p 1z 2m 5s 8p', '369m 147s 258p 1z 6m 4s 6p'];
    const g13 = buildGame({ hands: h13, de: '9m', rules: rulesFor(13) });
    expect(legal(g13, 0).discard.filter((t) => kindOf(t) === g13.deKind)).toEqual([]);
    const gn = buildGame({ hands: HANDS, de: '9m', rules: rulesFor(16, DEFAULT_RULES, false) });
    expect(gn.deKind).toBe(-1);
    expect(legal(gn, 0).discard.length).toBe(gn.p[0].hand.length);
  });
  it('规则电脑 400 局（16/13 张）从不打得；只剩得的局也打得完', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const g = newGame(seed % 4, mulberry32(seed), seed % 2 ? rulesFor(13) : DEFAULT_RULES);
      for (let i = 0; i < 5000 && g.phase !== 'over'; i++) {
        let moved = false;
        for (let s = 0; s < 4 && (g.phase as string) !== 'over'; s++) {
          const a = decide(g, s);
          if (!a) continue;
          if (a.type === 'discard') {
            const only = g.p[s].hand.every((t) => kindOf(t) === g.deKind);
            if (!only) expect(kindOf(a.tile)).not.toBe(g.deKind);
          }
          expect(act(g, s, a)).toBeNull();
          moved = true;
        }
        if (!moved) break;
      }
      expect(g.phase).toBe('over');
    }
  });
});

describe('服务器：客户端硬发打得的动作被拒绝', () => {
  it('房间返回 wildBan，牌没打出去，还是他的回合', () => {
    const f = fakeIO(1);
    const r = Room.create('80001', f.io);
    const P = ['p0', 'p1', 'p2', 'p3'];
    P.forEach((p, i) => r.connect(p, '玩家' + i));
    const g = buildGame({ hands: HANDS, de: '9m' });
    r.d.game = g; r.d.stage = 'playing';
    const w = g.p[0].hand.find((t) => kindOf(t) === g.deKind)!;
    expect(r.handle('p0', { t: 'act', a: { type: 'discard', tile: w } })).toBe('wildBan');
    expect(g.p[0].hand).toContain(w);
    expect(g.p[0].discards.length).toBe(0);
    expect(g.turn).toBe(0);
    const ok = g.p[0].hand.find((t) => kindOf(t) !== g.deKind)!;
    expect(r.handle('p0', { t: 'act', a: { type: 'discard', tile: ok } })).toBeNull();
  });
});

describe('开局提示里的花数（RULES §1，12-12）', () => {
  it('文案：0、1、3 张白板；得是白板时说红中；中英', async () => {
    (globalThis as any).document ??= { addEventListener: () => {}, documentElement: { classList: { add() {}, remove() {} } } };
    (globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    const { flowerLine } = await import('../src/client/wild');
    const W = 33, R = 31;
    // 老大 12-13：写总共加多少，和赖子那行一样一眼看懂
    expect(flowerLine(0, W, 'zh')).toBe('你没有白板');
    expect(flowerLine(1, W, 'zh')).toBe('你亮了 1 张白板：+4 胡、+1 番');
    expect(flowerLine(3, W, 'zh')).toBe('你亮了 3 张白板：+12 胡、+3 番');
    expect(flowerLine(0, R, 'zh')).toBe('你没有红中');
    expect(flowerLine(2, R, 'zh')).toBe('你亮了 2 张红中：+8 胡、+2 番');
    expect(flowerLine(0, W, 'en')).toBe('You have no White Dragon');
    expect(flowerLine(1, W, 'en')).toBe('You showed 1 White Dragon: +4 Hu, +1 Fan');
    expect(flowerLine(3, R, 'en')).toBe('You showed 3 Red Dragons: +12 Hu, +3 Fan');
    // 名牌上的白板数：悬停 / 长按的说明
    const { flowerTip } = await import('../src/client/wild');
    expect(flowerTip(1, W, 'zh')).toBe('已亮白板 1 张（+4 胡 +1 番）');
    expect(flowerTip(0, W, 'zh')).toBe('已亮白板 0 张');
    expect(flowerTip(2, R, 'zh')).toBe('已亮红中 2 张（+8 胡 +2 番）');
    expect(flowerTip(1, W, 'en')).toBe('White Dragon ×1 (flower)');
    expect(flowerTip(2, R, 'en')).toBe('Red Dragon ×2 (flower)');
    for (const n of [0, 1, 3]) for (const k of [W, R]) expect(flowerLine(n, k, 'en')).not.toMatch(/[一-鿿]/);
  });
  it('引擎：起手 0、1、3 张白板 → 补完花后 flowers 就是这么多；补花又摸到白板也算', () => {
    const base = ['147m 258s 369p 1234z 99m 47p', '123m 456m 78m 123p 456p 9s 9p', '258m 369s 147p 1234z 2m 3s 5p', '369m 147s 258p 1234z 6m 1s 8p'];
    const g0 = buildGame({ hands: base, de: '9m' });
    expect(g0.p.map((p) => p.flowers.length)).toEqual([0, 0, 0, 0]);
    // 东家把 4p 换成白板（1 张）；南家把 9s 9p 1z 换成 3 张白板
    const h1 = [base[0].replace('47p', '4p 7z'), '123m 456m 78m 123p 45p 777z', base[2], base[3]];
    const g1 = buildGame({ hands: h1, de: '9m', tail: '5z 6z 1s 2s' });
    expect(g1.p[0].flowers.length).toBe(1);
    expect(g1.p[1].flowers.length).toBe(3);
    // 补花摸上来的又是白板（牌尾先给一张白板）：再补一次，一共 1 + 1
    const h2 = [base[0].replace('47p', '4p 7z'), '123m 456m 78m 123p 456p 9s 9p'.replace('9s 9p', '9s 9p'), base[2], base[3]];
    const g2 = buildGame({ hands: h2, de: '9m', tail: '7z 5z' });
    expect(g2.p[0].flowers.length).toBe(2);
    expect(g2.p[0].hand.length).toBe(17);
  });
  it('得是白板：红中当花，起手的红中亮出来算花', () => {
    const h = ['147m 258s 369p 1234z 99m 4p 5z', '123m 456m 78m 123p 456p 9s 9p', '258m 369s 147p 1234z 2m 3s 5p', '369m 147s 258p 1234z 6m 1s 8p'];
    const g = buildGame({ hands: h, de: '7z', tail: '6z' });
    expect(g.flowerKind).toBe(31);
    expect(g.p[0].flowers.length).toBe(1);
  });
  it('13 张版没有花：起手 2 张白板留在手里，花数 0（RULES v2，白板顶替得原来那张）', () => {
    const h13 = ['147m 258s 369p 1z 99m 77z', '123m 456m 78m 123p 9s 9p', '258m 369s 147p 1z 2m 5s 8p', '369m 147s 258p 1z 6m 4s 6p'];
    const g = buildGame({ hands: h13, de: '9m', rules: rulesFor(13), tail: '5z 6z' });
    expect(g.flowerKind).toBe(-1);
    expect(g.p.map((p) => p.flowers.length)).toEqual([0, 0, 0, 0]);
    expect(g.p[0].hand.filter((t) => kindOf(t) === 33).length).toBe(2);
    expect(g.p[0].hand.length).toBe(14);
  });
});

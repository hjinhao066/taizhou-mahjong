import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/engine/tiles';
import { act, conserved, newGame } from '../src/games/ddz/game';
import { botView, decide } from '../src/games/ddz/bot';
import { rulesFor, type DdzMode } from '../src/games/ddz/rules';

function sim(mode: DdzMode, games: number, seed: number) {
  const rnd = mulberry32(seed);
  const stats = { landlordWins: 0, spring: 0, anti: 0, bombs: 0, steps: 0, maxMult: 0 };
  for (let i = 0; i < games; i++) {
    const R = rulesFor(mode, i % 2 ? { bidMode: 'rob' } : {});
    const g = newGame(R, Math.floor(rnd() * R.players), rnd);
    let guard = 0;
    while (g.phase !== 'over') {
      const s = g.turn;
      const a = decide(g, s);
      const err = act(g, s, a, rnd);
      if (err) throw new Error(`game ${i} seat ${s} ${err} ${JSON.stringify(a)}`);
      if (!conserved(g)) throw new Error('not conserved ' + i);
      if (++guard > 500) throw new Error('stuck ' + i);
    }
    stats.steps += guard;
    const r = g.result!;
    expect(r.money.reduce((a, b) => a + b, 0)).toBe(0);
    if (r.landlordWon) stats.landlordWins++;
    if (r.spring) stats.spring++;
    if (r.antiSpring) stats.anti++;
    stats.bombs += r.bombs;
    stats.maxMult = Math.max(stats.maxMult, r.mult);
  }
  return stats;
}

describe('ddz 模拟', () => {
  it('经典 3 人', () => {
    const N = Number(process.env.DDZ_SIM ?? 2000);
    const t = Date.now();
    const s = sim('classic', N, 1);
    console.log('classic', N, s, Date.now() - t, 'ms');
  }, 600_000);
  it('四人两副', () => {
    const N = Number(process.env.DDZ_SIM ?? 1000);
    const t = Date.now();
    const s = sim('four', N, 2);
    console.log('four', N, s, Date.now() - t, 'ms');
  }, 600_000);
});

describe('ddz 公平性', () => {
  it('电脑的视图里没有别人的手牌', () => {
    const rnd = mulberry32(99);
    for (const mode of ['classic', 'four'] as const) {
      const g = newGame(rulesFor(mode), 0, rnd);
      for (let s = 0; s < g.rules.players; s++) {
        const v = botView(g, s);
        const blob = JSON.stringify(v);
        expect(v.hand).toEqual(g.hands[s]);
        // 底牌叫完地主才给
        expect(v.bottom).toEqual([]);
        for (let o = 0; o < g.rules.players; o++) if (o !== s) {
          // 别人的手牌一张都不出现在视图的牌号里（played、lead 都是空的）
          const ids = [...v.hand, ...v.played, ...(v.lead?.cards ?? []), ...v.bottom];
          expect(ids.some((x) => g.hands[o].includes(x))).toBe(false);
        }
        expect(blob.includes('"hands"')).toBe(false);
      }
    }
  });
  it('同一局面、换掉别人的手牌，电脑的决定不变', () => {
    const rnd = mulberry32(7);
    const R = rulesFor('classic');
    for (let i = 0; i < 200; i++) {
      const g = newGame(R, 0, rnd);
      // 打到第 5 步左右
      for (let k = 0; k < 6 && g.phase !== 'over'; k++) act(g, g.turn, decide(g, g.turn), rnd);
      if (g.phase === 'over') continue;
      const s = g.turn;
      const a1 = decide(g, s);
      // 把另外两家的手牌互换（张数不同就换一部分），公开信息不变
      const o = [0, 1, 2].filter((x) => x !== s);
      const [h1, h2] = [g.hands[o[0]], g.hands[o[1]]];
      const n = Math.min(h1.length, h2.length);
      const swapped = { ...g, hands: g.hands.map((h, i) => (i === o[0] ? [...h2.slice(0, n), ...h1.slice(n)] : i === o[1] ? [...h1.slice(0, n), ...h2.slice(n)] : h)) };
      expect(decide(swapped, s)).toEqual(a1);
    }
  });
});

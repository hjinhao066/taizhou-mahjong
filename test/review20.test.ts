// 复审 20（新上下文挖虫）确认的 5 条：修前全挂
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { DEFAULT_TIMING } from '../src/engine/config';
import { decide } from '../src/engine/ai';
import { fakeIO } from './helpers';

const VOID = DEFAULT_TIMING.voidMs;

// A plays solo vs 3 rule bots with engine AI; returns when a hand ends by A's own action
function soloUntilHumanWin(seed: number) {
  const f = fakeIO(seed);
  const r = Room.create('61299', f.io);
  r.connect('A', 'A');
  r.d.picked = ['A']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
  r.handle('A', { t: 'start' });
  for (let i = 0; i < 3000; i++) {
    if (r.d.stage !== 'playing') return null;
    const g = r.d.game!;
    const v: any = r.view(0);
    const L = v.game.legal;
    const mine = (g.phase === 'play' && g.turn === 0) || (L?.claim && !L.responded);
    if (mine) {
      f.run(1000); // human thinks 1s -> idleFrom set
      let a: any = decide(g, 0);
      if (L.hu) a = { type: 'hu' }; else if (L.claim?.hu) a = { type: 'hu' };
      expect(r.handle('A', { t: 'act', a })).toBeNull();
      if ((r.d.stage as string) === 'result') return { f, r };
    } else f.run(300);
  }
  return null;
}

describe('复审 20：托管干等计时、turnLeft', () => {
  it('stale idleFrom after human win voids next hand at start', () => {
    let res: any = null;
    for (let s = 1; s < 80 && !res; s++) res = soloUntilHumanWin(s);
    expect(res).not.toBeNull();
    const { f, r } = res;
    f.run(VOID + 1000); // sat on result page 10 min
    const hn = r.d.handNo;
    r.handle('A', { t: 'next' });
    expect(r.d.stage).toBe('playing'); // expected: new hand runs
  });

  it('peng then discard: idleFrom not reset by the human action', () => {
    let found = false;
    for (let seed = 1; seed < 200 && !found; seed++) {
      const f = fakeIO(seed);
      const r = Room.create('61298', f.io);
      r.connect('A', 'A');
      r.d.picked = ['A']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
      r.handle('A', { t: 'start' });
      for (let i = 0; i < 2000 && r.d.stage === 'playing'; i++) {
        const g = r.d.game!;
        const v: any = r.view(0);
        const L = v.game.legal;
        if (L?.claim && !L.responded) {
          if (L.claim.peng) {
            f.run(9 * 60_000); // think 9 minutes on peng
            const from = r.d.idleFrom;
            r.handle('A', { t: 'act', a: { type: 'peng' } });
            if (r.d.game?.phase === 'play' && r.d.game.turn === 0) {
              f.run(61_000);
              found = true;
              expect(r.d.stage).toBe('playing');
            }
            break;
          }
          r.handle('A', { t: 'act', a: { type: 'pass' } });
        } else if (g.phase === 'play' && g.turn === 0) {
          const a: any = decide(g, 0);
          r.handle('A', { t: 'act', a: a.type === 'hu' ? { type: 'discard', tile: L.discard[0] } : a });
        } else f.run(300);
      }
    }
    expect(found).toBe(true);
  });

  it('turnLeft leaks who can claim in claim phase (2 humans)', () => {
    let leaked = false;
    for (let seed = 1; seed < 100 && !leaked; seed++) {
      const f = fakeIO(seed);
      const r = Room.create('61297', f.io);
      r.connect('A', 'A'); r.connect('B', 'B');
      r.handle('A', { t: 'start' });
      for (let i = 0; i < 400 && r.d.stage === 'playing'; i++) {
        const g = r.d.game!;
        if (g.phase === 'claim') {
          const vA: any = r.view(0);
          if (vA.game.turnLeft[1] > 0 && !vA.game.waiting.includes(1)) { leaked = true; console.log('seed', seed, 'A sees B turnLeft in claim', vA.game.turnLeft, 'waiting', vA.game.waiting, 'watcher', (r.view(-1) as any).game.turnLeft); break; }
        }
        for (const [p, s] of [['A', 0], ['B', 1]] as const) {
          const L = (r.view(s) as any).game?.legal;
          if (!L) continue;
          if (L.claim && !L.responded) r.handle(p, { t: 'act', a: { type: 'pass' } });
          else if (g.phase === 'play' && g.turn === s) r.handle(p, { t: 'act', a: { type: 'discard', tile: L.discard[0] } });
        }
        f.run(300);
      }
    }
    expect(leaked).toBe(false);
  });
});


function twoHumansToResult(seed: number) {
  const f = fakeIO(seed);
  const r = Room.create('61296', f.io);
  r.connect('A', 'A'); r.connect('B', 'B');
  r.handle('A', { t: 'start' });
  for (let i = 0; i < 3000 && r.d.stage === 'playing'; i++) {
    for (const [p, s] of [['A', 0], ['B', 1]] as const) {
      const g = r.d.game; if (!g || r.d.stage !== 'playing') break;
      const L = (r.view(s) as any).game?.legal;
      if (!L) continue;
      if (g.phase === 'play' && g.turn === s) r.handle(p, { t: 'act', a: L.hu ? { type: 'hu' } : { type: 'discard', tile: L.discard.at(-1) } });
      else if (L.claim && !L.responded) r.handle(p, { t: 'act', a: L.claim.hu ? { type: 'hu' } : { type: 'pass' } });
    }
    f.run(300);
  }
  return { f, r };
}

describe('复审 20：换座跟结算页、开局', () => {
  it('result-stage swap: result sheet names/money no longer match', () => {
    let hit = false;
    for (let seed = 1; seed < 60 && !hit; seed++) {
      const { r } = twoHumansToResult(seed);
      if (r.d.stage !== 'result') continue;
      const res = r.d.game!.result!;
      if (res.money[0] === res.money[1]) continue;
      hit = true;
      const winnerName = 'A';
      const moneyBefore = [...res.money];
      r.handle('A', { t: 'sit', seat: 1 });
      r.handle('B', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: true });
      const v: any = r.view(0);
      expect(r.d.seats[1]!.pid).toBe('A'); // 换成了
      expect(v.played[0].name).toBe(winnerName); // 这局谁坐哪不变
      expect(v.played[0].moved).toBe(true);
      expect(v.game.result.money).toEqual(moneyBefore); // 本局结果不被换乱
      expect(r.d.history.at(-1)!.money).toEqual([moneyBefore[1], moneyBefore[0], moneyBefore[2], moneyBefore[3]]); // 往局记录跟着人走
    }
    expect(hit).toBe(true);
  });

  it('swap pending across hand start: accept is reported as declined; card still in view mid-hand', () => {
    const f = fakeIO(5);
    const r = Room.create('61295', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    r.handle('B', { t: 'sit', seat: 0 }); // B asks host A
    const id = r.view(0).swapReq!.id;
    r.handle('A', { t: 'start' });
    const v: any = r.view(0);
    expect(v.swapReq).toBeNull();
    r.handle('A', { t: 'swapAns', id, ok: true });
    expect(f.log.some((l) => l.to === 'B' && l.m.t === 'notice' && /^swap/.test(l.m.key))).toBe(false);
    expect(r.d.seats[0]!.pid).toBe('A');
  });
});

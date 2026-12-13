// 老大 12-12：托管和超时按桌上在线真人数分两种
// 1 个真人：不自动托管、电脑不调模型、计时冻结；累计等满 10 分钟这局作废（不算分不记战绩），定时器清干净
// 2 个及以上：照旧超时托管，「托管中」和倒计时全桌看得见；人数变了规则跟着切
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { DEFAULT_TIMING } from '../src/engine/config';
import { fakeIO } from './helpers';

const VOID = DEFAULT_TIMING.voidMs;
function setup(humans: string[], seed = 4) {
  const f = fakeIO(seed);
  let calls = 0;
  const recs: unknown[] = [];
  f.io.think = () => { calls++; return new Promise(() => {}); };
  f.io.record = (r) => { recs.push(...r); };
  const r = Room.create('61240', f.io);
  for (const h of humans) r.connect(h, h);
  r.d.picked = [...humans]; // 固定座位：这里测的不是随机座位（老大 12-13 单人房随机座位）
  r.handle(humans[0], { t: 'start' });
  // 电脑都用大模型，好数调用次数
  for (const x of r.d.seats) if (x?.bot) x.ai = { model: 'haiku', persona: '稳健老手' };
  return { f, r, calls: () => calls, recs };
}
const myTurn = (r: Room, s: number) => r.d.game!.turn === s && r.d.game!.phase === 'play';

describe('托管和超时（老大 12-12）', () => {
  it('1 个真人：出牌超时不进托管，电脑不调模型', () => {
    const { f, r, calls } = setup(['A']);
    expect(myTurn(r, 0)).toBe(true);
    f.run(5 * 60_000);
    expect(r.d.seats[0]!.auto).toBe(false);
    expect(myTurn(r, 0)).toBe(true);
    expect(calls()).toBe(0);
    expect((r.view(0) as any).game.deadline).toBe(0); // 不显示出牌倒计时
  });
  it('1 个真人：等满 10 分钟这局作废，不记战绩不算分，回大厅，计时器全停', () => {
    const { f, r, calls, recs } = setup(['A']);
    const before = r.d.seats.map((x) => x?.score);
    const left = (r.view(0) as any).voidLeft;
    expect(left).toBeGreaterThan(VOID - 1000);
    f.run(VOID - 60_000);
    expect(r.d.stage).toBe('playing');
    f.run(60_001);
    expect(r.d.stage).toBe('lobby');
    expect(r.d.game).toBeNull();
    expect(recs).toHaveLength(0);
    expect(r.d.history).toHaveLength(0);
    expect(r.d.seats.map((x) => x?.score)).toEqual(before);
    expect(f.log.some((l) => l.to === 'A' && l.m.t === 'notice' && l.m.key === 'handVoid')).toBe(true);
    f.run(60_000); // 定时器跑完残留的一次性提示等
    expect(f.pending()).toBe(0);
    expect(calls()).toBe(0);
  });
  it('1 个真人：中途出了一张牌，重新计时（不是从开局累计）', () => {
    const { f, r } = setup(['A']);
    f.run(8 * 60_000);
    const L = (r.view(0) as any).game.legal;
    expect(r.handle('A', { t: 'act', a: { type: 'discard', tile: L.discard[0] } })).toBeNull();
    for (let i = 0; i < 200 && !myTurn(r, 0) && r.d.stage === 'playing'; i++) {
      const v: any = r.view(0);
      if (v.game?.legal?.claim && !v.game.legal.responded) r.handle('A', { t: 'act', a: { type: 'pass' } });
      f.run(500);
    }
    if (r.d.stage !== 'playing') return; // 极少数种子下这局提前结束
    f.run(8 * 60_000);
    expect(r.d.stage).toBe('playing');
  });
  it('1 个真人掉线：DO 不留闹钟；10 分钟后再回来，这局已经作废', () => {
    const { f, r } = setup(['A']);
    r.disconnect('A');
    f.run(5000);
    expect(f.pending()).toBe(0);
    f.run(VOID + 60_000);
    r.connect('A', '');
    expect(r.d.stage).toBe('lobby');
    expect(f.log.some((l) => l.to === 'A' && l.m.t === 'notice' && l.m.key === 'handVoid')).toBe(true);
  });
  it('2 个真人：出牌超时照旧托管，「托管中」和倒计时全桌看得见', () => {
    const { f, r } = setup(['A', 'B']);
    expect(myTurn(r, 0)).toBe(true);
    const vb: any = r.view(1);
    expect(vb.game.turnLeft[0]).toBeGreaterThan(30_000);
    f.run(DEFAULT_TIMING.turnMs + 100);
    expect(r.d.seats[0]!.auto).toBe(true);
    expect((r.view(1) as any).seats[0].auto).toBe(true);
    expect((r.view(0) as any).voidLeft ?? 0).toBe(0);
  });
  it('2 人变 1 人：规则跟着切；对方回来又切回去', () => {
    const { f, r } = setup(['A', 'B']);
    r.disconnect('B');
    f.run(DEFAULT_TIMING.turnMs + 5000);
    expect(r.d.seats[0]!.auto).toBe(false);
    expect(myTurn(r, 0)).toBe(true);
    r.connect('B', '');
    f.run(DEFAULT_TIMING.turnMs + 100);
    expect(r.d.seats[0]!.auto).toBe(true);
  });
});

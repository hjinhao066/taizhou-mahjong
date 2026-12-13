// 第一轮挖虫留下的 P2（2026-12-12，基线 39aa326）：每条修前失败、修后通过，留作回归
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

function setupRoom(n = 1, seed = 1) {
  const f = fakeIO(seed);
  const r = Room.create('61234', f.io);
  for (let i = 0; i < n; i++) r.connect('p' + i, 'P' + i);
  r.handle('p0', { t: 'start' });
  return { f, r };
}
function discardLast(r: Room, s = 0) {
  const L = (r.view(s) as any).game.legal;
  return r.handle('p' + s, { t: 'act', a: { type: 'discard', tile: L.discard.at(-1) } });
}

describe('dir2 S07 一次模型无效回答', () => {
  it('只统计一次降级', async () => {
    const { f, r } = setupRoom(1, 31);
    let resolve: ((v: any) => void) | undefined;
    f.io.think = () => new Promise((res) => { resolve = res; });
    for (const i of [1, 2, 3]) r.d.seats[i]!.ai = { model: 'm', persona: '冷面高手' };
    for (let i = 0; i < 2000 && !resolve; i++) { f.run(100); if (!resolve && r.d.game?.turn === 0 && r.d.game.phase === 'play') discardLast(r); }
    expect(resolve).toBeDefined();
    resolve!({ reply: null, usage: { model: 'm', inTok: 1, outTok: 1, cost: 0.01, ms: 20 }, error: 'aiInvalid' });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    const u = r.d.usage!.find((x) => x !== null)!;
    expect(u.calls).toBe(1);
    expect(u.fallbacks).toBe(1);
    expect(r.d.aiLog!.length).toBe(1);
  });
});

describe('dir2 S08 座位换人', () => {
  it('新人不继承上一个人的聊天冷却', () => {
    const f = fakeIO();
    const r = Room.create('61234', f.io);
    r.connect('a', 'A'); r.connect('b', 'B');
    expect(r.handle('b', { t: 'say', p: 1 })).toBeNull();
    r.handle('b', { t: 'leave' });
    f.run(1000);
    r.connect('c', 'C');
    expect(r.handle('c', { t: 'say', p: 1 })).toBeNull();
  });
});

describe('第一轮复审小问题：暂停期间迟到的模型回答', () => {
  it('有人回来后电脑马上重新想，不多等「回答迟到了多久」', async () => {
    const { f, r } = setupRoom(1, 31);
    let resolve: ((v: any) => void) | undefined, asked = 0;
    f.io.think = () => { asked++; return new Promise((res) => { resolve = res; }); };
    for (const i of [1, 2, 3]) r.d.seats[i]!.ai = { model: 'm', persona: '冷面高手' };
    for (let i = 0; i < 2000 && !resolve; i++) { f.run(100); if (!resolve && r.d.game?.turn === 0 && r.d.game.phase === 'play') discardLast(r); }
    expect(resolve).toBeDefined();
    r.disconnect('p0');           // T1 暂停
    f.run(5000);                  // 回答迟到 5 秒
    resolve!({ reply: null, usage: { model: 'm', inTok: 1, outTok: 1, cost: 0.01, ms: 20 }, error: 'aiInvalid' });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    f.run(60_000);                // 暂停一分钟
    const before = asked;
    r.connect('p0', 'P0');        // T3 回来
    f.run(1000);
    expect(asked).toBeGreaterThan(before); // 修前要等到 T3 + 5 秒才重新想
  });
});

describe('dir2b F9 复核补漏：改名', () => {
  it('游客改成保留名：报「这个名字不能用」，不是「名字不能为空」', () => {
    const f = fakeIO();
    const r = Room.create('61234', f.io);
    r.connect('a', 'A');
    expect(r.handle('a', { t: 'rename', name: '客服' })).toBe('nameReserved');
    expect(r.handle('a', { t: 'rename', name: '   ' })).toBe('emptyName');
  });
});

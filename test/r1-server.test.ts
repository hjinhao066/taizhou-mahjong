// 第一轮挖虫（2026-12-12，基线 f75cbc1）确认的服务端问题：每条修前失败、修后通过，留作回归
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { kindOf } from '../src/engine/tiles';
import { buildGame, fakeIO } from './helpers';

const P = ['p0aaaaaaaaaaaaaaaa', 'p1aaaaaaaaaaaaaaaa', 'p2aaaaaaaaaaaaaaaa', 'p3aaaaaaaaaaaaaaaa'];
function table(g: any) {
  const f = fakeIO(1);
  const r = Room.create('12345', f.io);
  P.forEach((p, i) => r.connect(p, '玩家' + i));
  r.d.game = g; r.d.stage = 'playing';
  return { f, r };
}

describe('dir2b F1 吃碰阶段的 waiting', () => {
  it('打出 1 万后，观战和别家不知道 2 号位手里有一对 1 万；2 号位自己知道', () => {
    const g = buildGame({ hands: ['147m 258s 36p 1234z 9m 9s 258m', '369m 369s 147p 258p 1234z', '11457m 147s 4789p 1234z', '2368m 2348s 1235p 678p 1z'], de: '6s' });
    const { r } = table(g);
    const t = g.p[0].hand.find((x) => kindOf(x) === 0)!;
    expect(r.handle(P[0], { t: 'act', a: { type: 'discard', tile: t } })).toBeNull();
    expect(g.phase).toBe('claim');
    expect((r.view(-1) as any).game.waiting).toEqual([]);
    expect((r.view(1) as any).game.waiting).toEqual([]);
    expect((r.view(0) as any).game.waiting).toEqual([]);
    expect((r.view(2) as any).game.waiting).toEqual([2]);
  });
  it('听牌标记全桌公开（RULES 第 3 节），但只发听没听，不发听哪几张', () => {
    const g = buildGame({ hands: ['147p 258p 36p 1234z 789s 99s', '123m 456m 789m 123s 456s 9p', '1234z 147m 258m 36m 47s 14p', '1234z 69m 58s 27p 58p 36s 78m'], de: '3p' });
    const { r } = table(g);
    for (const me of [-1, 0, 1]) {
      const v = (r.view(me) as any).game;
      expect(v.tenpai).toEqual([false, true, false, false]);
      expect(JSON.stringify(v)).not.toMatch(/"waits"|"tenpaiKinds"|"wins"/);
    }
  });
});

describe('dir2b F3 房主换人', () => {
  const mk = () => {
    const f = fakeIO(1);
    f.io.checkPasscode = (c) => c === 'right';
    f.io.models = () => [{ id: 'rule', label: 'r', paid: false, ready: true }, { id: 'opus', label: 'o', paid: true, ready: true }];
    const r = Room.create('12345', f.io);
    r.connect(P[0], 'A');
    expect(r.handle(P[0], { t: 'unlock', code: 'right' })).toBeNull();
    expect(r.handle(P[0], { t: 'addBot', seat: 1 })).toBeNull();
    return r;
  };
  it('房主掉线、新人接手房主：付费模型要重新输口令（AI.md）', () => {
    const r = mk();
    r.disconnect(P[0]);
    r.connect(P[2], '路人');
    expect(r.view(2).host).toBe(true);
    expect(r.handle(P[2], { t: 'setAI', seat: 1, model: 'opus', persona: '稳健老手' })).toBe('needPass');
  });
  it('房主主动离开，房主交给别人：也要重新输', () => {
    const r = mk();
    r.connect(P[2], 'B');
    r.handle(P[0], { t: 'leave' });
    expect(r.view(r.d.seats.findIndex((x) => x?.pid === P[2])).host).toBe(true);
    expect(r.handle(P[2], { t: 'setAI', seat: 1, model: 'opus', persona: '稳健老手' })).toBe('needPass');
  });
  it('原房主重连、房主没换：不用重输', () => {
    const r = mk();
    r.connect(P[2], 'B');
    r.d.stage = 'result';
    r.disconnect(P[0]); r.connect(P[0], 'A');
    expect(r.handle(P[0], { t: 'setAI', seat: 1, model: 'opus', persona: '稳健老手' })).toBeNull();
  });
});

import { PassGate } from '../src/server/room';

describe('dir2b F4 口令开新房间接着猜', () => {
  it('同一个分片里错的总数到上限，新开的房间也被锁；到点解锁', () => {
    let now = 0;
    const gate = new PassGate(() => now);
    const mk = (code: string) => {
      const f = fakeIO(1);
      f.io.checkPasscode = (c) => c === 'right';
      f.io.passGate = gate;
      const r = Room.create(code, f.io);
      r.connect(P[0], 'A');
      return r;
    };
    let locked = 0;
    for (let room = 0; room < 6; room++) {
      const r = mk(String(11111 + room));
      for (let i = 0; i < 5; i++) if (r.handle(P[0], { t: 'unlock', code: 'g' + i }) === 'passLocked') locked++;
    }
    expect(locked).toBeGreaterThan(0);
    expect(mk('22222').handle(P[0], { t: 'unlock', code: 'right' })).toBe('passLocked');
    now += 61 * 60 * 1000;
    expect(mk('33333').handle(P[0], { t: 'unlock', code: 'right' })).toBeNull();
  });
});

// ---- dir2 S01/S02/S03/S05：掉线、暂停、准备 ----
function setupRoom(n = 1, seed = 1) {
  const f = fakeIO(seed); // 这里的 fakeIO 一直有 1 个观战连接，房间实例不回收
  const r = Room.create('61234', f.io);
  for (let i = 0; i < n; i++) r.connect('p' + i, 'P' + i);
  r.handle('p0', { t: 'start' });
  return { f, r };
}
function discardLast(r: Room, s = 0) {
  const L = (r.view(s) as any).game.legal;
  return r.handle('p' + s, { t: 'act', a: { type: 'discard', tile: L.discard.at(-1) } });
}

describe('dir2 S01 掉线期间才轮到自己', () => {
  it('重连后恢复真人出牌期限，不是只剩 1.5 秒', () => {
    const { f, r } = setupRoom(2, 4);
    r.disconnect('p1');
    expect(discardLast(r)).toBeNull();
    expect(r.d.game!.turn).toBe(1);
    r.connect('p1', 'P1');
    expect((r.view(1) as any).game.deadline).toBeGreaterThan(25_000);
    f.run(1600);
    expect(r.d.seats[1]!.auto).toBe(false);
  });
});

describe('dir2 S02 全员离线暂停', () => {
  it('暂停期间不消耗真人剩余出牌时间', () => {
    // 单人局不再限时（老大 12-12），改成两个真人：都掉线暂停 45 秒，回来以后出牌时间还在
    const { f, r } = setupRoom(2, 4);
    f.run(1000);
    r.disconnect('p0'); r.disconnect('p1');
    const seq = r.d.game!.seq;
    f.run(45_000);
    expect(r.d.game!.seq).toBe(seq);
    r.connect('p1', 'P1');
    r.connect('p0', 'P0');
    expect((r.view(0) as any).game.deadline).toBeGreaterThan(20_000);
    f.run(1);
    expect(r.d.seats[0]!.auto).toBe(false);
  });
});

describe('dir2 S03 全员离线时迟到的模型回答', () => {
  it('不能推进已经暂停的牌局', async () => {
    const { f, r } = setupRoom(1, 31);
    let resolve: ((v: any) => void) | undefined;
    f.io.think = () => new Promise((res) => { resolve = res; });
    for (const i of [1, 2, 3]) r.d.seats[i]!.ai = { model: 'm', persona: '冷面高手' };
    for (let i = 0; i < 2000 && !resolve; i++) { f.run(100); if (!resolve && r.d.game?.turn === 0 && r.d.game.phase === 'play') discardLast(r); }
    expect(resolve).toBeDefined();
    r.disconnect('p0');
    const seq = r.d.game!.seq;
    expect(r.d.pauseSeq).toBe(seq);
    resolve!({ reply: null, usage: { model: 'm', inTok: 1, outTok: 1, cost: 0.01, ms: 20 }, error: 'aiInvalid' });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(r.d.game!.seq).toBe(seq);
    expect(r.d.pauseSeq).toBe(seq);
  });
});
describe('dir2 S05 结算时离线的人回来了', () => {
  it('要自己点下一局，别人不能替他开', () => {
    const { f, r } = setupRoom(2, 4);
    r.disconnect('p1');
    for (let i = 0; i < 2000 && r.d.stage === 'playing'; i++) {
      f.run(500);
      const g = r.d.game!;
      if (g.phase === 'play' && g.turn === 0) discardLast(r);
      else if (g.phase !== 'play' && (r.view(0) as any).game.waiting.includes(0)) r.handle('p0', { t: 'act', a: { type: 'pass' } });
    }
    expect(r.d.stage).toBe('result');
    r.connect('p1', 'P1');
    r.handle('p0', { t: 'next' });
    expect(r.d.stage).toBe('result');
    expect(r.d.ready[1]).toBe(false);
  });
});

describe('复核发现：S05 跨 DO 休眠', () => {
  it('结算页 DO 睡过去、从存档醒来，回来的人照样要自己点下一局', () => {
    const { f, r } = setupRoom(2, 4);
    r.disconnect('p1');
    for (let i = 0; i < 2000 && r.d.stage === 'playing'; i++) {
      f.run(500);
      const g = r.d.game!;
      if (g.phase === 'play' && g.turn === 0) discardLast(r);
      else if (g.phase !== 'play' && (r.view(0) as any).game.waiting.includes(0)) r.handle('p0', { t: 'act', a: { type: 'pass' } });
    }
    expect(r.d.stage).toBe('result');
    const woke = new Room(f.io, JSON.parse(JSON.stringify(r.d)));
    woke.connect('p1', 'P1');
    woke.handle('p0', { t: 'next' });
    expect(woke.d.stage).toBe('result');
    expect(woke.d.ready[1]).toBe(false);
  });
});

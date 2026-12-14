// 老大 12-13：一个真人配三个电脑开局时，真人的座位随机分到东南西北之一（原来总是东、总是庄）。
// 只在房间里只有 1 个真人、第一局开局前随机一次；自己「坐这里」选过座的不随机；2 个及以上真人不变。
// 第一局庄家仍然是东位（东位可能是电脑）
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

const seatOf = (r: Room, pid: string) => r.d.seats.findIndex((x) => x?.pid === pid);
function solo(seed: number, pre?: (r: Room) => void) {
  const f = fakeIO(seed);
  const r = Room.create('61260', f.io);
  r.connect('A', 'A');
  pre?.(r);
  expect(r.handle('A', { t: 'start' })).toBeNull();
  return r;
}

describe('单人房随机座位', () => {
  it('多次开局：真人的座位东南西北都出现，庄家一直是东位', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const r = solo(seed);
      const s = seatOf(r, 'A');
      seen.add(s);
      expect(r.d.dealer).toBe(0);
      expect(r.d.game!.dealer).toBe(0);
      expect(r.d.seats.every(Boolean)).toBe(true);
      expect(r.d.seats.filter((x) => !x!.bot)).toHaveLength(1);
      // 发给真人的界面：我的座位就是他实际的座位（风位、轮盘跟着变）
      expect((r.view(s) as any).me).toBe(s);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
  it('四个方位大致均匀（400 次，每个方位 60–140 次）', () => {
    const n = [0, 0, 0, 0];
    for (let seed = 1; seed <= 400; seed++) n[seatOf(solo(seed * 7919), 'A')]++;
    for (const c of n) { expect(c).toBeGreaterThan(60); expect(c).toBeLessThan(140); }
  });
  it('房主先加了电脑再开局：照样随机，电脑跟着挪', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = solo(seed, (r) => { r.handle('A', { t: 'addBot', seat: 1 }); r.handle('A', { t: 'addBot', seat: 2 }); });
      seen.add(seatOf(r, 'A'));
      expect(r.d.seats.filter((x) => x!.bot)).toHaveLength(3);
    }
    expect(seen.size).toBe(4);
  });
  it('自己「坐这里」选过座：尊重选择，不随机', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = solo(seed, (r) => r.handle('A', { t: 'sit', seat: 2 }));
      expect(seatOf(r, 'A')).toBe(2);
    }
    // 选回东位也算选过
    for (let seed = 1; seed <= 30; seed++) {
      const r = solo(seed, (r) => { r.handle('A', { t: 'sit', seat: 3 }); r.handle('A', { t: 'sit', seat: 0 }); });
      expect(seatOf(r, 'A')).toBe(0);
    }
  });
  it('两个真人的房间：不随机', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const f = fakeIO(seed);
      const r = Room.create('61261', f.io);
      r.connect('A', 'A'); r.connect('B', 'B');
      r.handle('A', { t: 'start' });
      expect(seatOf(r, 'A')).toBe(0);
      expect(seatOf(r, 'B')).toBe(1);
    }
  });
  it('只在第一局开局前随机：之后几局座位不变，按正常轮庄', () => {
    const r = solo(5);
    const s = seatOf(r, 'A');
    expect(r.d.handNo).toBe(1);
    // 第二局：座位不再变
    (r as any).d.stage = 'result';
    r.handle('A', { t: 'next' });
    expect(seatOf(r, 'A')).toBe(s);
  });
});

// 规则会话 12-14：选座只在真的选成以后才算「选过座」；第一局作废重开不重新随机
describe('选过座的标记（picked）和作废重开', () => {
  const picked = (r: Room) => (r.d.picked ?? []).slice().sort();
  it('单人房想留在东位：点自己的座位就算选过，开局不随机', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = solo(seed, (r) => expect(r.handle('A', { t: 'sit', seat: 0 })).toBeNull());
      expect(seatOf(r, 'A')).toBe(0);
    }
  });
  it('校验没过（座位号不对、对方掉线、冷却中）：picked 不变', () => {
    const f = fakeIO(3);
    const r = Room.create('61262', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    expect(r.handle('A', { t: 'sit', seat: 7 })).toBeNull();
    expect(picked(r)).toEqual([]);
    r.disconnect('B');
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBe('swapOffline');
    expect(picked(r)).toEqual([]);
    r.connect('B', 'B');
    // 发出换座请求：对方还没同意，不算选成
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBeNull();
    expect(picked(r)).toEqual([]);
    const id = (r as any).swapReq.id;
    expect(r.handle('B', { t: 'swapAns', ok: false, id })).toBeNull();
    expect(picked(r)).toEqual([]);
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBe('swapCool');
    expect(picked(r)).toEqual([]);
    expect(seatOf(r, 'A')).toBe(0);
  });
  it('对方同意换座：两个人都算选过；换到电脑或空位：自己算选过', () => {
    const f = fakeIO(4);
    const r = Room.create('61263', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBeNull();
    expect(r.handle('B', { t: 'swapAns', ok: true, id: (r as any).swapReq.id })).toBeNull();
    expect(seatOf(r, 'A')).toBe(1);
    expect(picked(r)).toEqual(['A', 'B']);
    const r2 = Room.create('61264', fakeIO(5).io);
    r2.connect('C', 'C');
    expect(r2.handle('C', { t: 'sit', seat: 3 })).toBeNull();
    expect(picked(r2)).toEqual(['C']);
  });
  it('第一局作废重开：保留原座位，不重新随机', () => {
    let moved = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const f = fakeIO(seed);
      const r = Room.create('61265', f.io);
      r.connect('A', 'A');
      expect(r.handle('A', { t: 'start' })).toBeNull();
      const s = seatOf(r, 'A');
      if (s !== 0) moved++;
      f.run(r.timing.voidMs * 2); // 电脑先打几手，轮到真人后干等满时限，这局作废回大厅
      expect(r.d.stage).toBe('lobby');
      expect(r.d.handNo).toBe(0);
      r.connect('A', 'A');
      expect(r.handle('A', { t: 'start' })).toBeNull();
      expect(seatOf(r, 'A')).toBe(s);
    }
    expect(moved).toBeGreaterThan(10); // 第一次确实随机过
  });
});

import { DdzRoom } from '../src/server/ddzRoom';
describe('斗地主单人房随机座位', () => {
  const seatOfD = (r: DdzRoom, pid: string) => r.d.seats.findIndex((x) => x?.pid === pid);
  it('多次开局：三个座位都出现；选过座的不随机；两个真人不随机', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const f = fakeIO(seed);
      const r = DdzRoom.create('5130' + (seed % 10), f.io);
      r.connect('me-aaaaaaaaaaaaaaaa', '我');
      expect(r.handle('me-aaaaaaaaaaaaaaaa', { t: 'start' })).toBeNull();
      seen.add(seatOfD(r, 'me-aaaaaaaaaaaaaaaa'));
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
    for (let seed = 1; seed <= 20; seed++) {
      const f = fakeIO(seed);
      const r = DdzRoom.create('51320', f.io);
      r.connect('me-aaaaaaaaaaaaaaaa', '我');
      r.handle('me-aaaaaaaaaaaaaaaa', { t: 'sit', seat: 1 });
      r.handle('me-aaaaaaaaaaaaaaaa', { t: 'start' });
      expect(seatOfD(r, 'me-aaaaaaaaaaaaaaaa')).toBe(1);
      const f2 = fakeIO(seed);
      const r2 = DdzRoom.create('51321', f2.io);
      r2.connect('a-aaaaaaaaaaaaaaaa', 'A'); r2.connect('b-bbbbbbbbbbbbbbbb', 'B');
      r2.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
      expect(seatOfD(r2, 'a-aaaaaaaaaaaaaaaa')).toBe(0);
    }
  });
});

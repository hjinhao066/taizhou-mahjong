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

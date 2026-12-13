import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { fakeIO, playHumans } from './helpers';

function lobby() {
  const f = fakeIO(15);
  const room = Room.create('61035', f.io);
  for (const name of ['A', 'B', 'C']) room.connect(name, name);
  return { f, room };
}

describe('局间换座与迟到的应答', () => {
  it('A 问 B 超时，C 刚问 B，原来的同意不能变成同意 C', () => {
    const { f, room } = lobby();
    room.handle('A', { t: 'sit', seat: 1 });
    const first = (room.view(1) as any).swapReq.id;
    f.run(30_001);
    room.handle('C', { t: 'sit', seat: 1 });
    const current = (room.view(1) as any).swapReq.id;
    room.handle('B', { t: 'swapAns', ok: true, id: first });
    expect(room.seatOf('B')).toBe(1);
    expect((room.view(1) as any).swapReq.from).toBe(2);
    expect(first).not.toBe(current);
    room.handle('B', { t: 'swapAns', ok: true, id: current });
    expect(room.seatOf('B')).toBe(2);
  });

  it('定时器回调晚到，也按请求发出后 30 秒截止', () => {
    const { f, room } = lobby();
    room.handle('A', { t: 'sit', seat: 1 });
    const id = (room.view(1) as any).swapReq.id;
    f.io.now = () => f.now() + 30_000;
    room.handle('B', { t: 'swapAns', ok: true, id });
    expect(room.seatOf('B')).toBe(1);
    expect(room.handle('A', { t: 'sit', seat: 1 })).toBe('swapCool');
  });

  it('明确指定了无效座位时不把电脑加到别的空位', () => {
    const { room } = lobby();
    for (const seat of [-1, 4, 2.5]) {
      expect(room.handle('A', { t: 'addBot', seat })).toBe('noSeat');
      expect(room.d.seats[3]).toBeNull();
    }
    expect(room.handle('A', { t: 'addBot' })).toBeNull();
    expect(room.d.seats[3]?.bot).toBe(true);
  });

  it('换座后本人和旁观者都能按原来的行读到当前座位，离开者无当前座位', () => {
    const { r } = playHumans(1, 21);
    const result = r.d.game!.result!;
    const money = [...result.money];
    expect(money[0]).not.toBe(money[1]);
    r.handle('p0', { t: 'sit', seat: 1 });
    r.handle('p1', { t: 'swapAns', id: r.view(r.seatOf('p1')).swapReq?.id, ok: true });
    r.handle('p1', { t: 'sit', seat: 2 });
    r.handle('p2', { t: 'swapAns', id: r.view(r.seatOf('p2')).swapReq?.id, ok: true });
    r.handle('p3', { t: 'leave' });
    for (const viewer of [-1, 0, 1, 2]) {
      const v = r.view(viewer) as any;
      expect(v.played.map((x: any) => x.currentSeat)).toEqual([1, 2, 0, -1]);
      expect(v.playedMe).toBe(viewer === -1 ? -1 : [2, 0, 1][viewer]);
      expect(v.played.some((x: any) => 'pid' in x)).toBe(false);
      expect(v.game.result.money).toEqual(money);
      for (let i = 0; i < 3; i++) expect(v.seats[v.played[i].currentSeat].score).toBe(money[i]);
    }
  });

  it('已经断线的发起人不能在不知情时被换走', () => {
    const { room } = lobby();
    room.handle('A', { t: 'sit', seat: 1 });
    room.disconnect('A');
    room.handle('B', { t: 'swapAns', ok: true });
    expect(room.seatOf('A')).toBe(0);
    expect((room.view(1) as any).swapReq).toBeNull();
    expect(room.handle('B', { t: 'sit', seat: 0 })).toBe('swapOffline');
  });
});

it('前一个请求过期后迟来的旧版无编号应答，不能用在新请求上', () => {
  const { room, f } = lobby();
  room.handle('A', { t: 'sit', seat: 1 });
  f.run(30_001);
  room.handle('C', { t: 'sit', seat: 1 });
  room.handle('B', { t: 'swapAns', ok: true });
  expect(room.seatOf('B')).toBe(1);
  expect(room.view(1).swapReq?.from).toBe(2);
});

it('同一座位已经换人，不能把原来要发给 B 的请求发给刚进房的 D', () => {
  const { room } = lobby();
  const request = { t: 'sit' as const, seat: 1, version: room.view(0).seatVersion };
  room.handle('B', { t: 'leave' });
  room.connect('D', 'D');
  expect(room.handle('A', request)).toBe('swapChanged');
  expect(room.view(1).swapReq).toBeNull();
  expect(room.seatOf('A')).toBe(0);
});

it('旧请求计时器延迟，下一位玩家仍然能在 30 秒后发出邀请', () => {
  const { room, f } = lobby();
  room.handle('A', { t: 'sit', seat: 1 });
  f.io.now = () => f.now() + 31_000;
  expect(room.handle('C', { t: 'sit', seat: 1 })).toBeNull();
  expect(room.view(1).swapReq?.from).toBe(2);
});

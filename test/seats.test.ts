// 老大 12-12：选座、换座。只在局与局之间；空位和电脑直接换；真人要对方同意，30 秒不回算拒绝；
// 累计分、准备状态、往局输赢跟着人走；庄家和风位跟座位走
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

function lobby(humans: string[]) {
  const f = fakeIO(3);
  const r = Room.create('61250', f.io);
  for (const h of humans) r.connect(h, h);
  return { f, r };
}
const seatOf = (r: Room, pid: string) => r.d.seats.findIndex((x) => x?.pid === pid);

describe('选座换座', () => {
  it('大厅：点空位坐过去，点电脑直接对调', () => {
    const { r } = lobby(['A']);
    expect(seatOf(r, 'A')).toBe(0);
    expect(r.handle('A', { t: 'sit', seat: 2 })).toBeNull();
    expect(seatOf(r, 'A')).toBe(2);
    expect(r.d.seats[0]).toBeNull();
    r.handle('A', { t: 'addBot', seat: 1 });
    const bot = r.d.seats[1]!.pid;
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBeNull();
    expect(seatOf(r, 'A')).toBe(1);
    expect(r.d.seats[2]!.pid).toBe(bot);
  });
  it('真人互换：对方同意才换，分数和准备状态跟着人走，庄家留在座位上', () => {
    const { r, f } = lobby(['A', 'B']);
    r.d.seats[0]!.score = 30; r.d.seats[1]!.score = -30;
    const dealer = r.d.dealer;
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBeNull();
    expect(seatOf(r, 'A')).toBe(0); // 还没换
    const vb: any = r.view(1);
    expect(vb.swapReq).toMatchObject({ from: 0, to: 1 });
    expect(vb.swapReq.left).toBeGreaterThan(29_000);
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBe('swapBusy');
    expect(r.handle('B', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: true })).toBeNull();
    expect(seatOf(r, 'A')).toBe(1);
    expect(seatOf(r, 'B')).toBe(0);
    expect(r.d.seats[1]!.score).toBe(30);
    expect(r.d.seats[0]!.score).toBe(-30);
    expect(r.d.dealer).toBe(dealer);
    expect((r.view(0) as any).swapReq).toBeNull();
    expect(f.pending()).toBe(0);
  });
  it('拒绝：不换，发起方收到提示', () => {
    const { r, f } = lobby(['A', 'B']);
    r.handle('A', { t: 'sit', seat: 1 });
    r.handle('B', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: false });
    expect(seatOf(r, 'A')).toBe(0);
    expect(f.log.some((l) => l.to === 'A' && l.m.t === 'notice' && l.m.key === 'swapDeclined')).toBe(true);
  });
  it('30 秒没回算拒绝，定时器清干净；之后再答也不换', () => {
    const { r, f } = lobby(['A', 'B']);
    r.handle('A', { t: 'sit', seat: 1 });
    const id = r.view(1).swapReq!.id;
    f.run(30_001);
    expect((r.view(1) as any).swapReq).toBeNull();
    expect(f.log.some((l) => l.to === 'A' && l.m.t === 'notice' && l.m.key === 'swapTimeout')).toBe(true);
    expect(f.pending()).toBe(0);
    r.handle('B', { t: 'swapAns', id, ok: true });
    expect(seatOf(r, 'A')).toBe(0);
  });
  it('只有被问的人能答；打牌中不能换', () => {
    const { r } = lobby(['A', 'B', 'C']);
    r.handle('A', { t: 'sit', seat: 1 });
    r.handle('C', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: true });
    expect(seatOf(r, 'A')).toBe(0);
    r.handle('B', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: false });
    r.handle('A', { t: 'start' });
    expect(r.handle('A', { t: 'sit', seat: 3 })).toBe('notDuringHand');
  });
  it('结算页能换，往局输赢跟着人走', () => {
    const { r, f } = lobby(['A', 'B']);
    r.d.history.push({ no: 1, winner: 0, how: 'zimo', money: [30, -10, -10, -10], dealer: 0 });
    r.d.stage = 'result';
    r.handle('A', { t: 'sit', seat: 1 });
    r.handle('B', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: true });
    expect(seatOf(r, 'A')).toBe(1);
    expect(r.d.history[0].money).toEqual([-10, 30, -10, -10]);
    expect(r.d.history[0].winner).toBe(1);
    void f;
  });
  it('被拒后 60 秒内不能再问同一个人；有人离座请求作废', () => {
    const { r, f } = lobby(['A', 'B', 'C']);
    r.handle('A', { t: 'sit', seat: 1 });
    r.handle('B', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: false });
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBe('swapCool');
    expect(r.handle('A', { t: 'sit', seat: 2 })).toBeNull(); // 问别人可以
    r.handle('C', { t: 'leave' });
    expect((r.view(0) as any).swapReq).toBeNull();
    expect(f.pending()).toBe(0);
    f.run(60_001);
    expect(r.handle('A', { t: 'sit', seat: 1 })).toBeNull();
  });
});

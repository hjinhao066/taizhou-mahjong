// 老大组队实测提的需求（12-12）：局间加人
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

/** 两个真人 + 两个电脑开局 */
function twoHumans(seed = 1) {
  const f = fakeIO(seed);
  const sentTo: { pid: string; m: any }[] = [];
  f.io.sendWatcher = (pid, msg) => { sentTo.push({ pid, m: JSON.parse(msg) }); };
  const r = Room.create('61234', f.io);
  r.connect('a', 'A'); r.connect('b', 'B');
  r.handle('a', { t: 'start' });
  return { f, r, sentTo };
}
/** 真人能胡就胡、能过就过、摸什么打什么，直到这局结束 */
function playOut(r: Room, f: ReturnType<typeof fakeIO>) {
  for (let i = 0; i < 20000 && r.d.stage === 'playing'; i++) {
    for (const [s, pid] of [[0, 'a'], [1, 'b']] as const) {
      const L = (r.view(s) as any).game?.legal;
      if (!L) continue;
      if (L.hu) r.handle(pid, { t: 'act', a: { type: 'hu' } });
      else if (L.claim && !L.responded) r.handle(pid, { t: 'act', a: L.claim.hu ? { type: 'hu' } : { type: 'pass' } });
      else if (L.discard.length) r.handle(pid, { t: 'act', a: { type: 'discard', tile: L.discard.at(-1) } });
    }
    f.run(500);
  }
}

describe('局间加人', () => {
  it('局中进来：不报 full，先排队观战；这局打完自动顶掉一个电脑入座，累计分从 0 开始', () => {
    const { f, r, sentTo } = twoHumans();
    expect(r.canSeat('c')).toBe(false);
    r.enqueue('c', 'C', null);
    playOut(r, f);
    expect(r.d.stage).toBe('result');
    const s = r.seatOf('c');
    expect(s).toBeGreaterThanOrEqual(2);
    expect(r.d.seats[s]!.bot).toBe(false);
    expect(r.d.seats[s]!.score).toBe(0);
    expect(sentTo.some((x) => x.pid === 'c' && x.m.t === 'seated')).toBe(true);
    expect(r.d.queue ?? []).toEqual([]);
    // 他用自己的 pid 连上来就是重连，坐在那个座位
    expect(r.connect('c', 'C')).toBeNull();
    expect(r.seatOf('c')).toBe(s);
  });
  it('结算页进来：就地顶掉一个电脑，累计分 0，全桌收到「C 加入了」', () => {
    const { f, r } = twoHumans();
    playOut(r, f);
    for (const s of [2, 3]) r.d.seats[s]!.score = 77;
    f.log.length = 0;
    expect(r.canSeat('c')).toBe(true);
    expect(r.connect('c', 'C')).toBeNull();
    const s = r.seatOf('c');
    expect([2, 3]).toContain(s);
    expect(r.d.seats[s]!.score).toBe(0);
    expect(f.log.some((e) => e.to === 'a' && e.m.t === 'joined' && e.m.name === 'C')).toBe(true);
  });
  it('四个真人坐满：再来的人只能观战排队，不报 full；有人走了再入座', () => {
    const f = fakeIO(1);
    f.io.sendWatcher = () => {};
    const r = Room.create('61234', f.io);
    for (const p of ['a', 'b', 'c', 'd']) r.connect(p, p.toUpperCase());
    expect(r.canSeat('e')).toBe(false);
    r.enqueue('e', 'E', null);
    expect(r.seatOf('e')).toBe(-1);
    r.handle('d', { t: 'leave' }); // 大厅里走了一个
    expect(r.seatOf('e')).toBe(3);
  });
  it('房主在结算页能请电脑离座腾位子；空着的座位下一局开局时补电脑', () => {
    const { f, r } = twoHumans();
    playOut(r, f);
    expect(r.handle('a', { t: 'removeBot', seat: 3 })).toBeNull();
    expect(r.d.seats[3]).toBeNull();
    r.handle('a', { t: 'next' }); r.handle('b', { t: 'next' });
    expect(r.d.stage).toBe('playing');
    expect(r.d.seats[3]?.bot).toBe(true);
  });
  it('战绩只记入座以后的局：结算页入座的新人，不记刚打完的那局', () => {
    const { f, r } = twoHumans();
    const recs: any[] = [];
    f.io.record = (x) => recs.push(...x);
    playOut(r, f);
    r.connect('c', 'C', { uid: 9, name: 'carol' });
    expect(recs.filter((x) => x.uid === 9)).toEqual([]);
  });
  it('dir3 C02 结算页新人顶替电脑：上一局的输赢仍记在原来那个电脑名下，新人不是付款人', () => {
    const { f, r } = twoHumans(26330);
    playOut(r, f);
    const old = [2, 3].map((s) => r.d.seats[s]!.name);
    expect(r.connect('c', 'C')).toBeNull();
    const s = r.seatOf('c');
    const v = r.view(s) as any;
    expect(v.played?.[s]?.name).toBe(old[s - 2]);
    expect(v.played?.[s]?.bot).toBe(true);
    expect(v.playedMe).toBe(-1);          // 新人没打这局
    expect((r.view(0) as any).playedMe).toBe(0);
    expect((r.view(-1) as any).played?.[s]?.name).toBe(old[s - 2]);
  });
});

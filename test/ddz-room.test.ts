// 斗地主房间：一人加电脑打完、结算对账、托管、断线、观战看不到手牌、换人数、战绩（DDZ.md 第 5 节）
import { afterEach, describe, expect, it } from 'vitest';
import { fakeIO } from './helpers';
import { DdzRoom } from '../src/server/ddzRoom';
import { FOUR_ENABLED } from '../src/games/ddz/rules';
import { AccountStore } from '../src/server/accounts';
import type { PlayRecord } from '../src/server/accounts';

/** 真人每次都托管给电脑打（点「托管」），一直打到出结果 */
function playOut(r: DdzRoom, f: ReturnType<typeof fakeIO>, pids: string[], maxMs = 3_600_000) {
  for (let t = 0; t < maxMs && r.d.stage === 'playing'; t += 1000) {
    for (const p of pids) {
      const s = r.seatOf(p);
      const v: any = r.view(s);
      if (v.g?.legal) {
        const L = v.g.legal;
        const a: any = v.g.phase === 'bid' ? { type: 'bid', v: L.bids.at(-1) } : L.canPass ? { type: 'pass' } : { type: 'play', cards: L.hints[0] };
        expect(r.handle(p, { t: 'act', a })).toBeNull();
      }
    }
    f.run(1000);
  }
}

// 四人局开关测试里会临时改，每条测试后改回默认（老大 12-13 已开四人）
afterEach(() => { DdzRoom.allowFour = FOUR_ENABLED; });

describe('斗地主房间', () => {
  it('一个真人 + 两个电脑：开局、叫分、打完、结算对账', () => {
    const f = fakeIO(7);
    const r = DdzRoom.create('51234', f.io);
    r.connect('me-aaaaaaaaaaaaaaaa', '我');
    expect(r.handle('me-aaaaaaaaaaaaaaaa', { t: 'start' })).toBeNull();
    expect(r.d.seats.slice(0, 3).every(Boolean)).toBe(true);
    expect(r.d.seats[3]).toBeNull();
    const v: any = r.view(0);
    expect(v.g.hand.length).toBe(17);
    expect(v.g.counts).toEqual([17, 17, 17]);
    expect(v.g.bottom).toBeNull(); // 叫完地主才亮底牌
    playOut(r, f, ['me-aaaaaaaaaaaaaaaa']);
    expect(r.d.stage).toBe('result');
    const res = r.d.game!.result!;
    expect(res.money.reduce((a, b) => a + b, 0)).toBe(0);
    expect(r.d.seats.slice(0, 3).map((s) => s!.score)).toEqual(res.money);
    // 地主拿到 20 张
    const total = r.d.game!.played.length + r.d.game!.hands.reduce((a, h) => a + h.length, 0);
    expect(total).toBe(54);
  });

  it('只有一个真人时不限时；另有真人在线时出牌超时进托管', () => {
    const f = fakeIO(3);
    const r = DdzRoom.create('51235', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    r.connect('b-bbbbbbbbbbbbbbbb', 'B');
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    // 两个真人：谁也不动，30 分钟内这局要么打完、要么一直有人超时托管
    f.run(30 * 60_000);
    expect(['result', 'playing']).toContain(r.d.stage);
    const g = r.d.game!;
    expect(g.phase === 'over' || g.phase === 'play').toBe(true);
    // 有人超时出牌过就会被托管
    if (g.phase === 'over' || g.events.some((e) => e.type === 'play')) expect(r.d.seats.some((s) => s && !s.bot && s.auto) || g.phase === 'over').toBe(true);
  });

  it('观战看不到任何人的手牌，结算时全亮', () => {
    const f = fakeIO(5);
    const r = DdzRoom.create('51236', f.io);
    r.connect('me-aaaaaaaaaaaaaaaa', '我');
    r.handle('me-aaaaaaaaaaaaaaaa', { t: 'start' });
    const w: any = r.view(-1);
    expect(w.g.hand).toBeNull();
    expect(w.g.legal).toBeNull();
    const me: any = r.view(0);
    // 别人的手牌不在我的视图里
    expect(JSON.stringify(me.g)).not.toContain(JSON.stringify(r.d.game!.hands[1]));
    playOut(r, f, ['me-aaaaaaaaaaaaaaaa']);
    const w2: any = r.view(-1);
    expect(w2.g.result.hands.length).toBe(3);
  });

  it('掉线：轮到他时 1.5 秒后电脑替打；回来接着打', () => {
    const f = fakeIO(11);
    const r = DdzRoom.create('51237', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    r.connect('b-bbbbbbbbbbbbbbbb', 'B');
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    r.disconnect('b-bbbbbbbbbbbbbbbb');
    playOut(r, f, ['a-aaaaaaaaaaaaaaaa']);
    expect(r.d.stage).toBe('result');
    r.connect('b-bbbbbbbbbbbbbbbb', 'B');
    expect(r.d.seats[1]!.online).toBe(true);
    // 结算时离线的人回来要自己点下一局
    expect(r.d.ready[1]).toBe(false);
  });

  it('掉线的真人轮到叫地主：替他「不叫」，不替他叫分（找虫可疑 3）', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const f = fakeIO(100 + seed);
      const r = DdzRoom.create('5130' + (seed % 10), f.io);
      r.connect('a-aaaaaaaaaaaaaaaa', 'A');
      r.connect('b-bbbbbbbbbbbbbbbb', 'B');
      r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
      r.disconnect('b-bbbbbbbbbbbbbbbb');
      // A 一直不叫；B 掉线由服务器代；电脑照常
      for (let i = 0; i < 200 && r.d.game!.phase === 'bid'; i++) {
        const g = r.d.game!;
        if (g.turn === 0) r.handle('a-aaaaaaaaaaaaaaaa', { t: 'act', a: { type: 'bid', v: 0 } });
        else f.run(5_000);
      }
      const bids = r.d.game!.events.filter((e: any) => (e.type === 'bid' || e.type === 'call' || e.type === 'rob') && e.seat === 1);
      expect(bids.every((e: any) => !e.v), `seed ${seed}`).toBe(true);
      expect(r.d.game!.landlord, `seed ${seed}`).not.toBe(1);
    }
  });

  it('两个真人一个掉线：轮到留下的那个时改成不限时，不会被超时托管（找虫可疑 5）', () => {
    const f = fakeIO(21);
    const r = DdzRoom.create('51241', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    r.connect('b-bbbbbbbbbbbbbbbb', 'B');
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    // 等到轮到 A
    for (let i = 0; i < 100 && r.d.game!.turn !== 0; i++) f.run(1_000);
    expect(r.d.game!.turn).toBe(0);
    r.disconnect('b-bbbbbbbbbbbbbbbb');
    const seq = r.d.game!.seq;
    // 2 分钟远超叫分 15 秒、出牌 25 秒的时限（再久会碰到「干等满 voidMs 作废这局」）
    f.run(2 * 60_000);
    // A 一直没动：还是轮到 A、没被托管
    expect(r.d.game!.seq).toBe(seq);
    expect(r.d.seats[0]!.auto).toBe(false);
  });

  it('四人局开关关着时：房主选四人被拒（开关留着，出问题能一行关掉）', () => {
    const r = DdzRoom.create('51240', fakeIO(14).io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    DdzRoom.allowFour = false;
    expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'mode', v: 'four' })).toBe('fourOff');
    expect(r.d.mode).toBe('classic');
  });

  it('大厅里换 4 人两副：25 张、底牌 8 张；换回 3 人时第 4 位的真人挪到电脑位', () => {
    DdzRoom.allowFour = true;
    const f = fakeIO(13);
    const r = DdzRoom.create('51238', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'mode', v: 'four' })).toBeNull();
    r.connect('b-bbbbbbbbbbbbbbbb', 'B');
    r.connect('c-cccccccccccccccc', 'C');
    r.connect('d-dddddddddddddddd', 'D');
    expect(r.seatOf('d-dddddddddddddddd')).toBe(3);
    // 4 个真人坐满：换不回 3 人
    expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'mode', v: 'classic' })).toBe('seatTaken');
    r.handle('c-cccccccccccccccc', { t: 'leave' });
    expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'mode', v: 'classic' })).toBeNull();
    expect(r.seatOf('d-dddddddddddddddd')).toBe(2);
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'mode', v: 'four' });
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    const v: any = r.view(0);
    expect(v.g.hand.length).toBe(25);
    expect(v.g.counts).toEqual([25, 25, 25, 25]);
    playOut(r, f, ['a-aaaaaaaaaaaaaaaa', 'b-bbbbbbbbbbbbbbbb', 'd-dddddddddddddddd']);
    expect(r.d.stage).toBe('result');
    expect(r.d.game!.result!.money.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('非房主不能开局、不能改规则；局中不能改', () => {
    const f = fakeIO(17);
    const r = DdzRoom.create('51239', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    r.connect('b-bbbbbbbbbbbbbbbb', 'B');
    expect(r.handle('b-bbbbbbbbbbbbbbbb', { t: 'start' })).toBe('hostOnly');
    expect(r.handle('b-bbbbbbbbbbbbbbbb', { t: 'mode', v: 'four' })).toBe('hostOnly');
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'mode', v: 'classic' })).toBe('notDuringHand');
    // 不是自己的回合不能动；手里没有的牌不能出
    const g = r.d.game!;
    const other = g.turn === 0 ? 'b-bbbbbbbbbbbbbbbb' : 'a-aaaaaaaaaaaaaaaa';
    if (r.d.seats[g.turn] && !r.d.seats[g.turn]!.bot) {
      expect(r.handle(other, { t: 'act', a: { type: 'bid', v: 1 } })).toBe('notYourTurn');
    }
  });

  it('坏输入：出不在手里的牌、重复的牌、空牌都拒绝', () => {
    const f = fakeIO(19);
    const r = DdzRoom.create('51240', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A');
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    // 一直叫到真人当地主或别人当
    for (let i = 0; i < 200 && r.d.game!.phase === 'bid'; i++) {
      if (r.d.game!.turn === 0) r.handle('a-aaaaaaaaaaaaaaaa', { t: 'act', a: { type: 'bid', v: 3 } });
      f.run(500);
    }
    for (let i = 0; i < 200 && r.d.game!.turn !== 0; i++) f.run(500);
    const g = r.d.game!;
    if (g.turn === 0 && g.phase === 'play') {
      const notMine = Array.from({ length: 54 }, (_, i) => i).find((x) => !g.hands[0].includes(x))!;
      expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'act', a: { type: 'play', cards: [notMine] } })).toBe('notInHand');
      expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'act', a: { type: 'play', cards: [g.hands[0][0], g.hands[0][0]] } })).toBe('notInHand');
      expect(r.handle('a-aaaaaaaaaaaaaaaa', { t: 'act', a: { type: 'play', cards: [] } })).toBe('noCards');
    }
  });

  it('战绩：登录用户记到斗地主，不混进麻将的累计', () => {
    const f = fakeIO(23);
    const recs: PlayRecord[] = [];
    f.io.record = (x) => recs.push(...x);
    const r = DdzRoom.create('51241', f.io);
    r.connect('a-aaaaaaaaaaaaaaaa', 'A', { uid: 9, name: '老王' });
    r.handle('a-aaaaaaaaaaaaaaaa', { t: 'start' });
    playOut(r, f, ['a-aaaaaaaaaaaaaaaa']);
    expect(recs.length).toBe(1);
    expect(recs[0].game).toBe('ddz');
    expect(recs[0].net).toBe(r.d.game!.result!.money[0]);
  });
});

describe('账号库：战绩分游戏', () => {
  it('斗地主的局进 game_stats 和斗地主战绩，麻将累计不动', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(':memory:');
    const sql = { exec: (q: string, ...b: unknown[]) => { const st = db.prepare(q); const args = b.map((x) => (x === undefined ? null : typeof x === 'boolean' ? Number(x) : x)) as any[]; const rows = /^\s*select/i.test(q) ? st.all(...args) : (st.run(...args), []); return { toArray: () => rows as any[] }; } };
    const st = new AccountStore(sql as any, () => 1_800_000_000_000);
    const reg = await st.register('laowang', 'password1', '1.1.1.1');
    expect(reg.ok).toBe(true);
    const uid = 1;
    st.record([{ uid, gid: 'g1', at: 1, room: '51241', game: 'ddz', tiles: 3 as any, wind: 0, won: true, zimo: false, net: 8, points: 4, mates: [] }]);
    st.record([{ uid, gid: 'g1', at: 1, room: '51241', game: 'ddz', tiles: 3 as any, wind: 0, won: true, zimo: false, net: 8, points: 4, mates: [] }]); // 重复不记
    expect(st.gameStats(uid, 'ddz')).toEqual({ score: 8, games: 1, wins: 1, best: 8 });
    expect(st.me(uid)!.games).toBe(0);
    expect(st.history(uid, 1, 'ddz').total).toBe(1);
    expect(st.history(uid, 1).total).toBe(0);
  });
});

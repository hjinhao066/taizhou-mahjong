// 账号：注册、登录、改密码、退出、错密码限速、记分和历史分页（node:sqlite 套成 DO 的 sql 接口）
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AccountStore, LOCK_MS, PAGE_SIZE, SESSION_MS, checkName, type PlayRecord, type Sql } from '../src/server/accounts';

function memSql(): Sql {
  const db = new DatabaseSync(':memory:');
  return {
    exec(q: string, ...b: unknown[]) {
      const st = db.prepare(q);
      const args = b.map((x) => (x === undefined ? null : typeof x === 'boolean' ? Number(x) : x)) as any[];
      const rows = /^\s*SELECT/i.test(q) ? (st.all(...args) as Record<string, unknown>[]) : (st.run(...args), []);
      return { toArray: () => rows };
    },
  };
}
function store() {
  let now = 1_800_000_000_000;
  const s = new AccountStore(memSql(), () => now);
  return { s, tick: (ms: number) => { now += ms; }, now: () => now };
}
const rec = (uid: number, gid: string, o: Partial<PlayRecord> = {}): PlayRecord => ({
  uid, gid, at: 1, room: '12345', tiles: 16, wind: 1, won: false, zimo: false, net: -5, points: 20,
  mates: [{ name: '阿福', bot: true, wind: 0 }, { name: '老大', bot: false, wind: 2 }, { name: '小玲', bot: true, wind: 3 }], ...o,
});

describe('账号', () => {
  it('用户名：3–16 个字、不分大小写唯一、只许字母数字汉字 _ -、屏蔽 admin 这类', async () => {
    expect(checkName('ab')).toEqual({ err: 'nameLen' });
    expect(checkName('a'.repeat(17))).toEqual({ err: 'nameLen' });
    expect(checkName('老大哥')).toEqual({ name: '老大哥', key: '老大哥' });
    expect(checkName('has space')).toEqual({ err: 'nameChars' });
    expect(checkName('<b>x</b>')).toEqual({ err: 'nameChars' });
    for (const n of ['admin', 'Admin', 'superADMIN1', '管理员小王', '官方号', 'guest', 'root']) expect(checkName(n)).toEqual({ err: 'nameReserved' });
    const { s } = store();
    expect((await s.register('Tester', 'secret1', '1.1.1.1')).ok).toBe(true);
    expect(await s.register('tester', 'secret2', '1.1.1.1')).toEqual({ ok: false, err: 'nameTaken' });
    expect(await s.register('Other', '12345', '1.1.1.1')).toEqual({ ok: false, err: 'pwLen' });
  });

  it('注册即登录；登录、会话 30 天过期、退出后会话作废', async () => {
    const { s, tick } = store();
    const r = await s.register('Tester', 'secret1', 'ip');
    if (!r.ok) throw new Error(r.err);
    expect(r.user).toEqual({ name: 'Tester', score: 0, games: 0, wins: 0, zimo: 0, best: 0, bestStreak: 0, av: '' });
    expect(await s.session(r.token)).toEqual({ uid: 1, name: 'Tester', key: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const l = await s.login('TESTER', 'secret1', 'ip');
    if (!l.ok) throw new Error(l.err);
    expect(l.token).not.toBe(r.token);
    await s.logout(l.token);
    expect(await s.session(l.token)).toBeNull();
    expect(await s.session(r.token)).not.toBeNull();
    tick(SESSION_MS + 1);
    expect(await s.session(r.token)).toBeNull();
  });

  it('密码只存加盐哈希，不存明文', async () => {
    const sql = memSql();
    const s = new AccountStore(sql);
    await s.register('Tester', 'mypassword', 'ip');
    const u = sql.exec('SELECT * FROM users').toArray()[0];
    expect(JSON.stringify(u)).not.toContain('mypassword');
    expect(String(u.hash).length).toBeGreaterThan(30);
    expect(u.iter).toBe(100000);
  });

  it('同一个用户名连续错 5 次锁 10 分钟（对的密码也进不去），时间到了能登', async () => {
    const { s, tick } = store();
    await s.register('Tester', 'secret1', 'a');
    for (let i = 0; i < 4; i++) expect(await s.login('Tester', 'wrong', 'ip' + i)).toEqual({ ok: false, err: 'badLogin' });
    const r5 = await s.login('Tester', 'wrong', 'ip9');
    expect(r5.ok === false && r5.err).toBe('locked');
    const r6 = await s.login('Tester', 'secret1', 'ip10');
    expect(r6.ok === false && r6.err).toBe('locked');
    tick(LOCK_MS + 1000);
    expect((await s.login('Tester', 'secret1', 'ip10')).ok).toBe(true);
  });

  it('同一个 IP 试 5 个不同用户名也锁', async () => {
    const { s } = store();
    await s.register('Tester', 'secret1', 'a');
    for (let i = 0; i < 4; i++) await s.login('user' + i, 'x', 'bad-ip');
    const r = await s.login('user9', 'x', 'bad-ip');
    expect(r.ok === false && r.err).toBe('locked');
    expect((await s.login('Tester', 'secret1', 'bad-ip')).ok).toBe(false);
    expect((await s.login('Tester', 'secret1', 'good-ip')).ok).toBe(true);
  });

  it('改密码要先输对旧密码；改完其他设备的会话全部作废、旧密码登不上', async () => {
    const { s } = store();
    const a = await s.register('Tester', 'secret1', 'ip');
    const b = await s.login('Tester', 'secret1', 'ip');
    if (!a.ok || !b.ok) throw new Error();
    expect(await s.changePassword(a.token, 'nope', 'newpass1', 'ip')).toEqual({ ok: false, err: 'badOld' });
    expect(await s.changePassword(a.token, 'secret1', '123', 'ip')).toEqual({ ok: false, err: 'pwLen' });
    const c = await s.changePassword(a.token, 'secret1', 'newpass1', 'ip');
    if (!c.ok) throw new Error(c.err);
    expect(await s.session(a.token)).toBeNull();
    expect(await s.session(b.token)).toBeNull();
    expect(await s.session(c.token)).not.toBeNull();
    expect((await s.login('Tester', 'secret1', 'ip')).ok).toBe(false);
    expect((await s.login('Tester', 'newpass1', 'ip')).ok).toBe(true);
    expect(await s.changePassword('garbage-token-garbage-token', 'x', 'yyyyyy', 'ip')).toEqual({ ok: false, err: 'noSession' });
  });

  it('记分：净输赢累计、对局数、胡牌、自摸、最大牌点；同一局只记一次；历史 20 条一页', async () => {
    const { s } = store();
    await s.register('Tester', 'secret1', 'ip');
    s.record([rec(1, 'g1', { won: true, zimo: true, net: 120, points: 130 })]);
    s.record([rec(1, 'g1', { won: true, zimo: true, net: 120, points: 130 })]);
    s.record([rec(1, 'g2', { won: true, net: 40, points: 60, tiles: 13 })]);
    s.record([rec(1, 'g3'), rec(99, 'g3')]);
    expect(s.me(1)).toEqual({ name: 'Tester', score: 155, games: 3, wins: 2, zimo: 1, best: 130, bestStreak: 0, av: '' });
    for (let i = 4; i <= 25; i++) s.record([rec(1, 'g' + i, { room: String(10000 + i) })]);
    const p1 = s.history(1, 1);
    expect(p1.total).toBe(25);
    expect(p1.pages).toBe(2);
    expect(p1.items.length).toBe(PAGE_SIZE);
    expect(p1.items[0].room).toBe('10025');
    const p2 = s.history(1, 2);
    expect(p2.items.length).toBe(5);
    expect(p2.items.at(-1)).toMatchObject({ won: true, zimo: true, net: 120, points: 130, tiles: 16, wind: 1, dealer: false });
    expect(p2.items.at(-1)!.mates).toEqual([{ name: '阿福', bot: true, wind: 0 }, { name: '老大', bot: false, wind: 2 }, { name: '小玲', bot: true, wind: 3 }]);
    expect(p2.items.at(-1)!.wilds).toBe(true);
    s.record([rec(1, 'g26', { wilds: false })]);
    expect(s.history(1, 1).items[0]).toMatchObject({ tiles: 16, wilds: false });
    expect(s.history(1, 99).page).toBe(2);
    expect(s.history(2, 1)).toEqual({ items: [], total: 0, page: 1, pages: 1 });
  });
});

import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

describe('房间记战绩', () => {
  const playOut = (r: Room, f: ReturnType<typeof fakeIO>) => { for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) f.run(1000); };

  it('登录用户用账号名入座、不能改名；打完一局记一条（坐哪家、庄、输赢、同桌电脑标明）', () => {
    const f = fakeIO(3);
    const recs: PlayRecord[][] = [];
    f.io.record = (x) => recs.push(x);
    const r = Room.create('51234', f.io);
    r.connect('p1', '随便填的名字', { uid: 7, name: 'Tester' });
    r.connect('p2', '游客');
    expect(r.d.seats[0]!.name).toBe('Tester');
    expect(r.handle('p1', { t: 'rename', name: 'xx' })).toBe('accountName');
    r.handle('p1', { t: 'tiles', v: 13 });
    r.handle('p1', { t: 'start' });
    r.d.seats[0]!.auto = true; r.d.seats[1]!.auto = true;
    playOut(r, f);
    expect(recs.length).toBe(1);
    expect(recs[0].length).toBe(1); // 游客不记
    const x = recs[0][0];
    const g = r.d.game!;
    expect(x).toMatchObject({ uid: 7, room: '51234', tiles: 13, wind: (0 - g.dealer + 4) % 4, net: g.result!.money[0], won: g.result!.winner === 0 });
    expect(x.mates.map((m) => m.bot)).toEqual([false, true, true]);
    expect(x.mates[0].name).toBe('游客');
  });

  it('全是游客和电脑的局不记', () => {
    const f = fakeIO(4);
    let called = 0;
    f.io.record = () => { called++; };
    const r = Room.create('51235', f.io);
    r.connect('p1', 'A');
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    r.d.seats[0]!.auto = true;
    playOut(r, f);
    expect(r.d.stage).toBe('result');
    expect(called).toBe(0);
  });

  it('中途点离开（托管打完）照样记', () => {
    const f = fakeIO(5);
    const recs: PlayRecord[][] = [];
    f.io.record = (x) => recs.push(x);
    const r = Room.create('51236', f.io);
    r.connect('p1', '', { uid: 9, name: 'Leaver' });
    r.connect('p2', 'B');
    r.handle('p1', { t: 'start' });
    f.run(2000);
    r.handle('p1', { t: 'leave' });
    r.d.seats[1]!.auto = true;
    playOut(r, f);
    expect(recs.flat().map((x) => x.uid)).toEqual([9]);
  });
});

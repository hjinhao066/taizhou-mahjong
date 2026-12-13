// 老大 12-12（特洛伊提）：改名。游客点自己的名字改（校验跟账号名一样，1–16 个字）；登录用户在「我的战绩」改账号名，
// 唯一、不分大小写、要限速；历史里的同桌存 uid，改名后显示新名字
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AccountStore, RENAME_PER_DAY, checkName, type PlayRecord, type Sql } from '../src/server/accounts';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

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
async function two() {
  let now = 1_800_000_000_000;
  const s = new AccountStore(memSql(), () => now);
  const a = await s.register('Alice', 'secret12', '1.1.1.1');
  const b = await s.register('Bobby', 'secret12', '1.1.1.2');
  if (!a.ok || !b.ok) throw new Error('reg');
  return { s, ta: a.token, tb: b.token, tick: (ms: number) => { now += ms; } };
}

describe('登录用户改账号名', () => {
  it('改成新名字：资料、登录都用新名字，旧名字登不进去', async () => {
    const { s, ta } = await two();
    const r = await s.renameByToken(ta, 'Alicia', '1.1.1.1');
    expect(r).toMatchObject({ ok: true, user: { name: 'Alicia' } });
    expect(s.me((await s.session(ta))!.uid)?.name).toBe('Alicia');
    expect((await s.login('alicia', 'secret12', '9.9.9.9')).ok).toBe(true);
    expect(await s.login('Alice', 'secret12', '9.9.9.9')).toMatchObject({ ok: false, err: 'badLogin' });
  });
  it('名字被占（不分大小写）、保留名、冒充电脑、太长：拒', async () => {
    const { s, ta } = await two();
    expect(await s.renameByToken(ta, 'BOBBY', '1.1.1.1')).toEqual({ ok: false, err: 'nameTaken' });
    expect(await s.renameByToken(ta, 'admin', '1.1.1.1')).toEqual({ ok: false, err: 'nameReserved' });
    expect(await s.renameByToken(ta, '阿福', '1.1.1.1')).toMatchObject({ ok: false }); // 账号名最少 3 个字，先被长度拦
    expect(await s.renameByToken(ta, 'a'.repeat(17), '1.1.1.1')).toEqual({ ok: false, err: 'nameLen' });
    expect(await s.renameByToken('nope'.repeat(8), 'Zed', '1.1.1.1')).toEqual({ ok: false, err: 'noSession' });
    expect(s.me((await s.session(ta))!.uid)?.name).toBe('Alice');
    expect('err' in checkName('阿 福')).toBe(true);
  });
  it('改回自己名字的大小写可以；限速：一天最多改 RENAME_PER_DAY 次（被占的也算），过一天恢复', async () => {
    const { s, ta, tick } = await two();
    expect((await s.renameByToken(ta, 'ALICE', '1.1.1.1')).ok).toBe(true);
    for (let i = 1; i < RENAME_PER_DAY; i++) expect((await s.renameByToken(ta, 'Alice' + i, '1.1.1.1')).ok).toBe(true);
    const r = await s.renameByToken(ta, 'Another', '1.1.1.1');
    expect(r).toMatchObject({ ok: false, err: 'renameLimit' });
    tick(24 * 3600 * 1000 + 1);
    expect((await s.renameByToken(ta, 'Another', '1.1.1.1')).ok).toBe(true);
  });
  it('历史里的同桌存 uid：同桌改名后，战绩里显示新名字；电脑和游客照旧', async () => {
    const { s, ta, tb } = await two();
    const ua = (await s.session(ta))!.uid, ub = (await s.session(tb))!.uid;
    const rec: PlayRecord = { uid: ua, gid: 'g1', at: 1, room: '12345', tiles: 16, wind: 0, won: true, zimo: false, net: 10, points: 20,
      mates: [{ name: 'Bobby', bot: false, wind: 1, uid: ub }, { name: '阿福', bot: true, wind: 2 }, { name: '游客甲', bot: false, wind: 3 }] };
    s.record([rec]);
    expect((await s.renameByToken(tb, 'Robert', '1.1.1.2')).ok).toBe(true);
    const h = s.history(ua, 1);
    expect(h.items[0].mates.map((m) => m.name)).toEqual(['Robert', '阿福', '游客甲']);
    expect(JSON.stringify(h.items[0].mates)).not.toContain('"uid"'); // uid 不发给前端
  });
});

describe('游客改名', () => {
  function room() {
    const f = fakeIO(1);
    const r = Room.create('61234', f.io);
    r.connect('a', 'A'); r.connect('b', 'B');
    return { f, r };
  }
  it('1–16 个字；17 个字、保留名、冒充电脑拒；改完全桌看到', () => {
    const { r } = room();
    expect(r.handle('a', { t: 'rename', name: '一二三四五六七八九十一二三四五六' })).toBeNull();
    expect((r.view(1) as any).seats[0].name).toBe('一二三四五六七八九十一二三四五六');
    expect(r.handle('a', { t: 'rename', name: '一二三四五六七八九十一二三四五六七' })).toBe('nameLen');
    expect(r.handle('a', { t: 'rename', name: '阿福' })).toBe('nameReserved');
    expect(r.handle('a', { t: 'rename', name: '客服' })).toBe('nameReserved');
    expect(r.handle('a', { t: 'rename', name: '小' })).toBeNull();
    expect((r.view(1) as any).seats[0].name).toBe('小');
  });
  it('局中也能改：只改显示，牌局不动', () => {
    const { r } = room();
    r.handle('a', { t: 'start' });
    const seq = r.d.game!.seq, hand = r.d.game!.p[0].hand.slice();
    expect(r.handle('a', { t: 'rename', name: 'Ann' })).toBeNull();
    expect(r.d.game!.seq).toBe(seq);
    expect(r.d.game!.p[0].hand).toEqual(hand);
    expect((r.view(1) as any).seats[0].name).toBe('Ann');
  });
  it('登录用户在别处改了账号名：房间里这个账号的座位跟着换名字', () => {
    const { r } = room();
    r.connect('c', 'Old', { uid: 7, name: 'Old' });
    const s = r.seatOf('c');
    r.setAcctName(7, 'Newer');
    expect((r.view(0) as any).seats[s].name).toBe('Newer');
  });
});

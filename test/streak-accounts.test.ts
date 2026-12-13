// 「我的战绩」记最高连庄（RULES.md 5.6）：每条历史带这局连了几庄，个人最高连庄累计；旧表自动补列
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AccountStore, type PlayRecord, type Sql } from '../src/server/accounts';

function memSql(db = new DatabaseSync(':memory:')): Sql {
  return {
    exec(q: string, ...b: unknown[]) {
      const st = db.prepare(q);
      const args = b.map((x) => (x === undefined ? null : typeof x === 'boolean' ? Number(x) : x)) as any[];
      const rows = /^\s*SELECT/i.test(q) ? (st.all(...args) as Record<string, unknown>[]) : (st.run(...args), []);
      return { toArray: () => rows };
    },
  };
}
const rec = (uid: number, gid: string, o: Partial<PlayRecord> = {}): PlayRecord => ({
  uid, gid, at: 1, room: '12345', tiles: 16, wind: 0, won: true, zimo: true, net: 60, points: 130, mates: [], ...o,
});

describe('战绩里的连庄', () => {
  it('历史每条带连庄数，个人最高连庄取最大，不带字段的按 0', async () => {
    const s = new AccountStore(memSql(), () => 1_800_000_000_000);
    await s.register('Tester', 'secret1', 'ip');
    s.record([rec(1, 'g1', { streak: 1 })]);
    s.record([rec(1, 'g2', { streak: 3 })]);
    s.record([rec(1, 'g3', { streak: 2 })]);
    s.record([rec(1, 'g4', { won: false, zimo: false, net: -5, wind: 2 })]);
    expect(s.me(1)!.bestStreak).toBe(3);
    const items = s.history(1, 1).items;
    expect(items.map((x) => x.streak)).toEqual([0, 2, 3, 1]);
  });
  it('坏数（负数、小数、字符串）不写进库', async () => {
    const s = new AccountStore(memSql(), () => 1_800_000_000_000);
    await s.register('Tester', 'secret1', 'ip');
    s.record([rec(1, 'g1', { streak: -4 })]);
    s.record([rec(1, 'g2', { streak: 2.9 })]);
    s.record([rec(1, 'g3', { streak: 'x' as any })]);
    expect(s.me(1)!.bestStreak).toBe(2);
    expect(s.history(1, 1).items.map((x) => x.streak)).toEqual([0, 2, 0]);
  });
  it('线上旧表（没有连庄列）：开库时补上，旧记录按 0', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL, hash TEXT NOT NULL, iter INTEGER NOT NULL, created INTEGER NOT NULL,
      score INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
      zimo INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0)`);
    db.exec(`CREATE TABLE history (id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL, gid TEXT NOT NULL, at INTEGER NOT NULL, room TEXT NOT NULL,
      tiles INTEGER NOT NULL, wind INTEGER NOT NULL, won INTEGER NOT NULL, zimo INTEGER NOT NULL, net INTEGER NOT NULL,
      points INTEGER NOT NULL, mates TEXT NOT NULL, UNIQUE (uid, gid))`);
    db.exec(`INSERT INTO users (name, name_key, salt, hash, iter, created) VALUES ('Old', 'old', 's', 'h', 1, 1)`);
    db.exec(`INSERT INTO history (uid, gid, at, room, tiles, wind, won, zimo, net, points, mates) VALUES (1, 'old1', 1, '1', 16, 0, 1, 1, 5, 50, '[]')`);
    const s = new AccountStore(memSql(db), () => 1);
    expect(s.me(1)!.bestStreak).toBe(0);
    expect(s.history(1, 1).items[0].streak).toBe(0);
    s.record([rec(1, 'g9', { streak: 4 })]);
    expect(s.me(1)!.bestStreak).toBe(4);
    // 再开一次库不报错（列已经有了）
    expect(() => new AccountStore(memSql(db), () => 1)).not.toThrow();
  });
});

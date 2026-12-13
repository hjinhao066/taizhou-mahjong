// 第一轮挖虫：性能（dir4 P1-01/02/03）。量测数字见 ~/reports/mahjong-bugfix-20261212；这里留回归门槛
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { Room, type RoomIO } from '../src/server/room';
import { AccountStore } from '../src/server/accounts';
import { waitingOn } from '../src/engine/game';
import { decide } from '../src/engine/ai';
import { mulberry32 } from '../src/engine/tiles';

function mkIO(seed: number) {
  let now = 0, id = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  const c = { full: 0, small: 0, persist: 0, watchers: 0 };
  const io: RoomIO = {
    send: (_p, m) => { if (m.startsWith('{"t":"state"')) c.full++; else c.small++; },
    sendWatchers: (m) => { if (m.startsWith('{"t":"state"')) c.full += c.watchers; else c.small += c.watchers; },
    watchers: () => c.watchers,
    setTimer: (ms, cb) => { const t = { at: now + ms, cb, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    persist: () => { c.persist++; },
    now: () => now, rnd: mulberry32(seed),
  };
  const run = (ms: number) => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = t.at; t.cb(); } now = end; };
  return { io, c, run };
}
const P = ['pa', 'pb', 'pc', 'pd'];

describe('dir4 P1-02 战绩写入', () => {
  it('history 表只维护一个索引（去重用的 UNIQUE），按人分页查询照样按新到旧', () => {
    const db = new DatabaseSync(':memory:');
    const sql: any = { exec: (q: string, ...b: any[]) => { const st = db.prepare(q); const rows = /^\s*SELECT/i.test(q) ? st.all(...b) : (st.run(...b), []); return { toArray: () => rows }; } };
    const s = new AccountStore(sql, () => 1);
    expect((db.prepare('PRAGMA index_list(history)').all() as any[]).map((i) => i.name)).toEqual(['sqlite_autoindex_history_1']);
    db.prepare("INSERT INTO users (name, name_key, salt, hash, iter, created) VALUES ('a','a','s','h',1,0)").run();
    s.record([1, 2, 3].map((n) => ({ uid: 1, gid: 'g' + n, at: n, room: '1234' + n, tiles: 16, wilds: true, wind: 0, won: false, zimo: false, net: n, points: 0, mates: [] })) as any);
    s.record([{ uid: 1, gid: 'g2', at: 9, room: '99999', tiles: 16, wilds: true, wind: 0, won: false, zimo: false, net: 100, points: 0, mates: [] }] as any);
    expect(s.history(1, 1).items.map((x) => x.room)).toEqual(['12343', '12342', '12341']);
  });
});

describe('dir4 P1-01 观战进场', () => {
  it('200 个观众依次进场：完整状态只给新来的人各发一份，别人只收合并后的人数', () => {
    const x = mkIO(1);
    const r = Room.create('12345', x.io);
    P.forEach((p, i) => r.connect(p, 'P' + i));
    x.c.full = 0;
    for (let i = 0; i < 200; i++) {
      x.c.watchers++;
      r.watcherJoined((m) => { if (m.startsWith('{"t":"state"')) x.c.full++; });
      x.run(150);
    }
    x.run(1000);
    expect(x.c.full).toBe(200); // 原来 20,100 + 800
  });
});

describe('dir4 P1-03 四人点下一局', () => {
  it('最后一人点下一局直接开局：只存一次、只广播一次', () => {
    const x = mkIO(7);
    const r = Room.create('12345', x.io);
    P.forEach((p, i) => r.connect(p, 'P' + i));
    r.handle(P[0], { t: 'start' });
    for (let i = 0; i < 5000 && r.d.stage === 'playing'; i++) {
      const g = r.d.game!;
      const s = waitingOn(g)[0];
      if (s === undefined) { x.run(100); continue; }
      r.handle(P[s], { t: 'act', a: decide(g, s)! });
    }
    expect(r.d.stage).toBe('result');
    const p0 = x.c.persist, f0 = x.c.full;
    for (const p of P) r.handle(p, { t: 'next' });
    expect(r.d.stage).toBe('playing');
    expect(x.c.persist - p0).toBe(4); // 原来 5
    expect(x.c.full - f0).toBe(16); // 原来 20
  });
});

describe('复核发现：续局起手满贯', () => {
  it('最后一人点下一局、新局一开就结束：结算状态照样发给四个人', () => {
    const x = mkIO(575);
    const r = Room.create('12345', x.io);
    P.forEach((p, i) => r.connect(p, 'P' + i));
    r.handle(P[0], { t: 'start' });
    for (let i = 0; i < 5000 && r.d.stage === 'playing'; i++) {
      const g = r.d.game!;
      const s = waitingOn(g)[0];
      if (s === undefined) { x.run(100); continue; }
      r.handle(P[s], { t: 'act', a: decide(g, s)! });
    }
    expect(r.d.stage).toBe('result');
    const hand = r.d.handNo;
    for (const p of P.slice(0, 3)) r.handle(p, { t: 'next' });
    const f0 = x.c.full;
    r.handle(P[3], { t: 'next' });
    expect(r.d.handNo).toBe(hand + 1);
    expect(r.d.stage).toBe('result'); // 种子 575：新局起手满贯
    expect(x.c.full - f0).toBe(4);
  });
});

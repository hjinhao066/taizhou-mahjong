// 第一轮挖虫留下的安全 P2（dir2b F7–F10、F12）：每条修前失败、修后通过
import { describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AccountStore, checkName, LOCK_MS, type Sql } from '../src/server/accounts';
import { cleanName } from '../src/server/room';

function memSql(): Sql {
  const db = new DatabaseSync(':memory:');
  return { exec(q: string, ...b: unknown[]) { const st = db.prepare(q); const a = b.map((x) => (x === undefined ? null : typeof x === 'boolean' ? Number(x) : x)) as any[]; const rows = /^\s*SELECT/i.test(q) ? (st.all(...a) as any[]) : (st.run(...a), []); return { toArray: () => rows }; } } as Sql;
}
function store() {
  let now = 1_800_000_000_000;
  const s = new AccountStore(memSql(), () => now);
  return { s, tick: (ms: number) => { now += ms; } };
}

describe('dir2b F9 名字', () => {
  it('隐形字符、混用西里尔字母、插分隔符的保留名都拒绝；正常名字照常通过', () => {
    expect('err' in checkName('ㅤㅤㅤ')).toBe(true);
    expect('err' in checkName('abㅤcd')).toBe(true);
    expect('err' in checkName('аdmin')).toBe(true);
    expect(checkName('管_理_员')).toEqual({ err: 'nameReserved' });
    expect(checkName('o-f-f-i-c-i-a-l')).toEqual({ err: 'nameReserved' });
    for (const ok of ['老大哥', 'Tester_1', 'Иван', '小玲-2']) expect('err' in checkName(ok)).toBe(false);
  });
  it('游客名也去掉隐形字符，不能直接叫「官方」「客服」', () => {
    expect(cleanName('ㅤㅤㅤ')).toBe('');
    expect(cleanName('官方')).toBe('');
    expect(cleanName('客_服')).toBe('');
    expect(cleanName('老大')).toBe('老大');
  });
});

describe('dir2b F10 注册限速', () => {
  it('同一 IP 一小时内最多注册 10 个（锁 10 分钟解开后不能马上再来 10 个）', async () => {
    const { s, tick } = store();
    let ok = 0, t = 0;
    for (let i = 0; i < 30; i++) { const r = await s.register('user' + i, 'pw123456', '1.2.3.4'); if (r.ok) { if (t < 3600_000) ok++; } else { tick(LOCK_MS + 1); t += LOCK_MS + 1; } }
    expect(ok).toBeLessThanOrEqual(10);
  }, 60000);
});

describe('dir2b F12 注册枚举名字', () => {
  it('nameTaken 也算进 IP 注册限速', async () => {
    const { s } = store();
    await s.register('alice', 'right-pw', '9.9.9.9');
    let taken = 0;
    for (let i = 0; i < 50; i++) { const r = await s.register('alice', 'pw123456', '6.6.6.6'); if (!r.ok && r.err === 'nameTaken') taken++; }
    expect(taken).toBeLessThanOrEqual(10);
  }, 60000);
});

describe('dir2b F8 退出、改密码后还连着的旧连接', () => {
  it('结算记战绩前查会话：会话已作废的不记', async () => {
    const { s } = store();
    const r = await s.register('alice', 'right-pw', '9.9.9.9');
    if (!r.ok) throw new Error(r.err);
    const who = (await s.session(r.token))!;
    expect(who.key).toBeTruthy();
    const rec = (gid: string) => ({ uid: who.uid, key: who.key, gid, at: 1, room: '12345', tiles: 16 as const, wilds: true, wind: 0, won: false, zimo: false, net: -5, points: 0, mates: [] });
    s.record([rec('g1')]);
    expect(s.history(who.uid, 1).total).toBe(1);
    await s.logout(r.token);
    s.record([rec('g2')]);
    expect(s.history(who.uid, 1).total).toBe(1);
  });
});

vi.mock('cloudflare:workers', () => ({ DurableObject: class { ctx: any; env: any; constructor(ctx: any, env: any) { this.ctx = ctx; this.env = env; } } }));
(globalThis as any).WebSocketRequestResponsePair = class { constructor(public a: string, public b: string) {} };
const { default: worker } = await import('../src/server/worker');

describe('dir2b F7 /ws 跨站握手', () => {
  const env = () => {
    const seen: string[] = [];
    return { seen, env: {
      SHARD: { idFromName: () => 'x', get: () => ({ fetch: async (q: Request) => { seen.push(q.url); return new Response('ok'); } }) },
      ACCOUNTS: { idFromName: () => 'g', get: () => ({ session: async () => ({ uid: 7, name: 'alice', key: 'k' }) }) },
    } as any };
  };
  const ws = (origin?: string) => new Request('https://mahjong.example/ws?room=12345&pid=aaaaaaaaaaaaaaaaaaaa', {
    headers: { Upgrade: 'websocket', Cookie: 'mj_s=' + 'a'.repeat(43), ...(origin ? { Origin: origin } : {}) } });
  it('别的站发起的握手拒绝', async () => {
    const e = env();
    expect((await worker.fetch(ws('https://evil.example'), e.env)).status).toBe(403);
    expect(e.seen.length).toBe(0);
  });
  it('本站页面照常连，带上账号', async () => {
    const e = env();
    expect((await worker.fetch(ws('https://mahjong.example'), e.env)).status).toBe(200);
    expect(e.seen[0]).toContain('acct=7');
  });
});

describe('dir2b F9 复核补漏', () => {
  it('游客名：全角、西里尔混用、软连字符、空格隔开的电脑名都拦', () => {
    for (const n of ['аdmin', 'ａｄｍｉｎ', 'ad­min', '阿 福', '阿_福']) expect(cleanName(n)).toBe('');
  });
  it('跨词拼出保留词的正常名字不误伤（账号名和游客名）', () => {
    for (const n of ['Ahmad_Minh', 'Brad-Mint']) expect('err' in checkName(n)).toBe(false);
    for (const n of ['Brad Mint', 'Staffan', 'Rootbeer', 'Guest', 'Test']) expect(cleanName(n)).toBe(n);
  });
  it('整个名字去掉分隔符就是保留词的照样拦', () => {
    for (const n of ['ad_min', 'o-f-f-i-c-i-a-l', '管_理_员', '客-服']) expect(checkName(n)).toEqual({ err: 'nameReserved' });
    for (const n of ['ad min', '官 方', 'Claude']) expect(cleanName(n)).toBe('');
  });
});

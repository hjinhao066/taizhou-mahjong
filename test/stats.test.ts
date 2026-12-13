// 隐藏的访问和游玩统计（老大 12-13，包 D）：记录、不存原始 IP、管理口令、查询、90 天清理、前端计时
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  adminApi, themeWishApi, cleanBeat, csv, hourly, recordBeat, resetAdminFails, resetStatsSchema, resetThrottle, returning, throttled, totals, visitApi, visitors,
} from '../src/server/stats';
import { deviceType, loadSession, step } from '../src/client/stats';

/** 用 Node 自带的 SQLite 冒充 D1（prepare/bind/run/all/first/batch），SQL 原样跑 */
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async run() { db.prepare(sql).run(...(args as any[])); return { success: true }; },
    async all<T>() { return { results: db.prepare(sql).all(...(args as any[])) as T[] }; },
    async first<T>() { return (db.prepare(sql).get(...(args as any[])) as T) ?? null; },
    sql,
  });
  return {
    raw: db,
    prepare: (sql: string) => stmt(sql),
    async batch(list: any[]) { for (const s of list) await s.run(); return []; },
  } as any;
}

const NOW = Date.UTC(2026, 11, 13, 4, 0, 0); // 北京时间 12-13 12:00
const beat = (o: Partial<Record<string, unknown>> = {}) => ({ v: 'visitor-aaaa', s: 'session-1111', st: NOW - 60_000, on: 60, pl: 0, h: 0, va: [], sa: false, dv: 'phone', ...o });
let db: any;
const env = (o: Record<string, unknown> = {}) => ({ STATS: db, IP_SALT: 'test-salt', ADMIN_PASS: 'test-admin-pass', ...o }) as any;

beforeEach(() => { db = fakeD1(); resetStatsSchema(); resetThrottle(); resetAdminFails(); });

describe('记录：开始、心跳、结束写同一行', () => {
  it('开始一拍插一行，心跳只增不减，结束打上 ended', async () => {
    await recordBeat(db, cleanBeat(beat(), NOW)!, { ip: '203.0.113.7', country: 'CN' }, env(), NOW);
    await recordBeat(db, cleanBeat(beat({ on: 300, pl: 200, h: 1, va: ['16'] }), NOW + 300_000)!, { ip: '203.0.113.7', country: 'CN' }, env(), NOW + 300_000);
    // 晚到的旧一拍（时长更小）不把数改小
    await recordBeat(db, cleanBeat(beat({ on: 100, pl: 50 }), NOW + 301_000)!, { ip: '203.0.113.7', country: 'CN' }, env(), NOW + 301_000);
    await recordBeat(db, cleanBeat(beat({ on: 420, pl: 300, h: 2, va: ['16', 'nw'], end: true }), NOW + 420_000)!, { ip: '203.0.113.7', country: 'CN' }, env(), NOW + 420_000);
    const rows = db.raw.prepare('SELECT * FROM visits').all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sid: 'session-1111', vid: 'visitor-aaaa', online: 420, playing: 300, hands: 2, variants: '16,nw', ended: 1, country: 'CN', device: 'phone', started: NOW - 60_000, last: NOW + 420_000 });
  });

  it('别人猜到会话 id 也改不了（访客 id 对不上不更新）', async () => {
    await recordBeat(db, cleanBeat(beat(), NOW)!, { ip: '1.1.1.1', country: null }, env(), NOW);
    await recordBeat(db, cleanBeat(beat({ v: 'attacker-zz', on: 9999, h: 99 }), NOW + 1000)!, { ip: '1.1.1.1', country: null }, env(), NOW + 1000);
    expect(db.raw.prepare('SELECT vid, hands FROM visits').all()).toEqual([{ vid: 'visitor-aaaa', hands: 0 }]);
  });

  it('登录了：账号只在带 who 的那拍查一次，之后的拍子不带也留着', async () => {
    let asked = 0;
    const account = async () => { asked++; return { uid: 7, name: '老大' }; };
    await recordBeat(db, cleanBeat(beat({ who: true }), NOW)!, { ip: '1.1.1.1', country: null, account }, env(), NOW);
    await recordBeat(db, cleanBeat(beat({ on: 400 }), NOW + 400_000)!, { ip: '1.1.1.1', country: null, account }, env(), NOW + 400_000);
    expect(asked).toBe(1);
    expect(db.raw.prepare('SELECT uid, name, online FROM visits').get()).toEqual({ uid: 7, name: '老大', online: 400 });
  });

  it('存储里找不到原始 IP：只有加盐哈希；没配盐就什么都不存', async () => {
    const ip = '203.0.113.77';
    await recordBeat(db, cleanBeat(beat(), NOW)!, { ip, country: 'CN' }, env(), NOW);
    await recordBeat(db, cleanBeat(beat({ s: 'session-2222' }), NOW)!, { ip, country: 'CN' }, env({ IP_SALT: undefined }), NOW);
    const dump = JSON.stringify(db.raw.prepare('SELECT * FROM visits').all());
    expect(dump).not.toContain(ip);
    expect(dump).not.toContain('203.0.113');
    const [a, b] = db.raw.prepare('SELECT iph FROM visits ORDER BY sid').all() as { iph: string | null }[];
    expect(a.iph).toMatch(/^[0-9a-f]{20}$/);
    expect(b.iph).toBeNull();
  });

  it('斗地主页的拍：玩法记成 ddz，不算进麻将 16 张（复审 25-5）', () => {
    const b = cleanBeat({ v: 'visitor-aaaa', s: 'session-1111', st: NOW - 10_000, on: 5, pl: 0, h: 1, va: ['ddz'], dv: 'phone' }, NOW)!;
    expect(b.va).toEqual(['ddz']);
  });

  it('坏输入：认不出的 id 整条不收；数字夹在范围里；玩法和设备只认白名单', () => {
    expect(cleanBeat({ v: 'x', s: 'session-1111' }, NOW)).toBeNull();
    expect(cleanBeat({ v: 'visitor-aaaa', s: "'; DROP TABLE visits;--" }, NOW)).toBeNull();
    const b = cleanBeat({ v: 'visitor-aaaa', s: 'session-1111', st: NOW - 10_000, on: 1e9, pl: 1e9, h: -5, va: ['16', 'evil', 'nw'], dv: 'toaster', sa: 'yes' }, NOW)!;
    expect(b.on).toBeLessThanOrEqual(70);
    expect(b.pl).toBe(b.on);
    expect(b.h).toBe(0);
    expect(b.va).toEqual(['16', 'nw']);
    expect(b.dv).toBe('desktop');
    expect(b.sa).toBe(false);
    // 开始时间不能在将来、也不能早于两天
    expect(cleanBeat({ v: 'visitor-aaaa', s: 'session-1111', st: NOW + 1e9 }, NOW)!.st).toBe(NOW);
  });

  it('防刷：同一个会话 20 秒内只写一次，结束那拍不受限；同一个 IP 每分钟最多 30 次', () => {
    expect(throttled('s-1', 'ip', false, NOW)).toBe(false);
    expect(throttled('s-1', 'ip', false, NOW + 5_000)).toBe(true);
    expect(throttled('s-1', 'ip', true, NOW + 6_000)).toBe(false);
    expect(throttled('s-1', 'ip', false, NOW + 30_000)).toBe(false);
    resetThrottle();
    let ok = 0;
    for (let i = 0; i < 50; i++) if (!throttled('s-' + i, 'one-ip', false, NOW)) ok++;
    expect(ok).toBe(30);
  });
});

describe('/api/visit', () => {
  const url = new URL('https://mahjong.example/api/visit');
  const req = (body: string, h: Record<string, string> = { Origin: 'https://mahjong.example' }) => new Request(url, { method: 'POST', body, headers: h });
  it('别的网站页面发的拒（没带 Origin 的照收）；太大、不是 JSON 都拒；没绑库就安静地不记', async () => {
    expect((await visitApi(req(JSON.stringify(beat()), { 'Sec-Fetch-Site': 'cross-site' }), env(), url)).status).toBe(403);
    expect((await visitApi(req(JSON.stringify(beat()), { Origin: 'https://evil.example' }), env(), url)).status).toBe(403);
    expect((await visitApi(req('x'.repeat(3000)), env(), url)).status).toBe(413);
    expect((await visitApi(req('{bad'), env(), url)).status).toBe(400);
    expect((await visitApi(req(JSON.stringify(beat())), env({ STATS: undefined }), url)).status).toBe(204);
    const r = await visitApi(req(JSON.stringify({ ...beat(), st: Date.now() - 1000, on: 1 })), env(), url);
    expect(r.status).toBe(204);
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM visits').get()).toEqual({ n: 1 });
  });
});

describe('管理页 /admin/stats', () => {
  const U = 'https://mahjong.example';
  const get = (path: string, cookie = '') => adminApi(new Request(U + path, { headers: cookie ? { Cookie: cookie } : {} }), env(), new URL(U + path));
  const wish = (text: unknown, id = 's5Y1zO7VH_319rAS', origin = U, overrides = {}) => {
    const url = new URL(U + '/api/theme-wish');
    return themeWishApi(new Request(url, { method: 'POST', body: JSON.stringify({ id, text }),
      headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' } }), env(overrides), url);
  };
  it('主题许愿只收同源请求，拒绝空白、超长、坏格式和未接好的收件箱', async () => {
    for (const text of [' ', '\u200b\u200d', '龙'.repeat(241), null, 5, {}]) expect((await wish(text)).status).toBe(400);
    expect((await wish('月亮', '短')).status).toBe(400);
    expect((await wish('月亮', undefined, 'https://other.example')).status).toBe(403);
    expect((await wish('月亮', undefined, U, { STATS: undefined })).status).toBe(503);
    expect((await wish('月亮', undefined, U, { ADMIN_PASS: undefined })).status).toBe(503);
    expect((await wish('月亮', undefined, U, { STATS: { prepare() { throw Error('offline'); } } })).status).toBe(503);
    expect((await wish('龙'.repeat(240))).status).toBe(204);
  });
  it('匿名许愿重试只落一条，管理页转义，未登录、CSV 和公开页面不回传内容', async () => {
    const text = '月光🎐</script><b>青花</b>';
    const all = await Promise.all([wish(text), wish(text)]);
    expect(all.map(x => x.status)).toEqual([204, 204]);
    expect((await wish('同一请求号不覆盖')).status).toBe(409);
    expect(db.raw.prepare('SELECT text FROM theme_wishes').all()).toEqual([{ text }]);
    expect(await (await get('/admin/stats')).text()).not.toContain('月光');
    const ck = (await login('test-admin-pass')).headers.get('Set-Cookie')!.split(';')[0];
    const html = await (await get('/admin/stats', ck)).text();
    expect(html).toContain('主题许愿');
    expect(html).toContain('月光🎐&lt;/script&gt;&lt;b&gt;青花&lt;/b&gt;');
    expect(html).not.toContain(text);
    expect(await (await get('/admin/stats.csv', ck)).text()).not.toContain('月光');
  });
  it('频繁发送会限流，按最新优先分批查看，过期内容清理', async () => {
    for (let n = 0; n < 6; n++) expect((await wish('新主题', 'ABC01234567890ab' + n)).status).toBe(204);
    expect((await wish('过快', 'ABC01234567890zz')).status).toBe(429);
    const stmt = db.raw.prepare('INSERT INTO theme_wishes(id, text, at) VALUES(?,?,?)');
    for (let i=1; i<=21; i++) stmt.run('page-'+i, '想要第'+i+'款', Date.now());
    stmt.run('old','已过期',Date.now()-91*86400000);
    const ck = (await login('test-admin-pass')).headers.get('Set-Cookie')!.split(';')[0];
    const page = await (await get('/admin/stats',ck)).text();
    expect(page).toContain('想要第21款');
    expect(page).not.toContain('想要第1款');
    const older = page.match(/href="(\/admin\/stats\?before=\d+#theme-wishes)"/)![1];
    expect(await (await get(older,ck)).text()).toContain('想要第1款');
    expect(db.raw.prepare("SELECT id FROM theme_wishes WHERE id='old'").get()).toBeUndefined();
  });
  const login = (p: string) => {
    const body = new URLSearchParams({ p });
    return adminApi(new Request(U + '/admin/stats', { method: 'POST', body, headers: { Origin: U, 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '9.9.9.9' } }), env(), new URL(U + '/admin/stats'));
  };
  beforeEach(async () => {
    await recordBeat(db, cleanBeat(beat({ st: Date.now() - 60_000 }), Date.now())!, { ip: '1.1.1.1', country: 'CN' }, env(), Date.now());
  });

  it('没配管理口令：当没有这个页面（404）', async () => {
    const r = await adminApi(new Request(U + '/admin/stats'), env({ ADMIN_PASS: undefined }), new URL(U + '/admin/stats'));
    expect(r.status).toBe(404);
  });
  it('没有口令打不开：只给登录框，看不到任何数据；CSV 401', async () => {
    const r = await get('/admin/stats');
    const t = await r.text();
    expect(t).toContain('管理口令');
    expect(t).not.toContain('visitor-aa');
    expect(t).not.toContain('访客明细');
    expect(r.headers.get('X-Robots-Tag')).toContain('noindex');
    expect((await get('/admin/stats.csv')).status).toBe(401);
    // 伪造的 cookie 也不行
    expect((await get('/admin/stats.csv', `mj_admin=${Date.now() + 1e6}.AAAA`)).status).toBe(401);
  });
  it('口令错 401，连错 5 次锁 10 分钟（对的也进不去）；口令对拿到 cookie，能看页面和导出 CSV', async () => {
    for (let i = 0; i < 5; i++) expect((await login('wrong')).status).toBe(401);
    expect((await login('test-admin-pass')).status).toBe(429);
    resetAdminFails();
    const ok = await login('test-admin-pass');
    expect(ok.status).toBe(303);
    const ck = ok.headers.get('Set-Cookie')!;
    expect(ck).toMatch(/HttpOnly/);
    expect(ck).toMatch(/SameSite=Strict/);
    expect(ck).toMatch(/Secure/);
    const cookie = ck.split(';')[0];
    const page = await (await get('/admin/stats', cookie)).text();
    expect(page).toContain('访客明细');
    expect(page).toContain('visitor-aa');
    const c = await get('/admin/stats.csv', cookie);
    expect(c.headers.get('Content-Type')).toContain('text/csv');
    expect(await c.text()).toContain('visitor-aaaa');
    // 口令换了，旧 cookie 作废
    const r2 = await adminApi(new Request(U + '/admin/stats.csv', { headers: { Cookie: cookie } }), env({ ADMIN_PASS: 'new-pass' }), new URL(U + '/admin/stats.csv'));
    expect(r2.status).toBe(401);
  });
});

describe('查询', () => {
  const H = 3_600_000, D = 24 * H;
  async function seed() {
    const add = (v: string, s: string, st: number, on: number, pl: number, h: number, name: string | null = null) =>
      db.raw.prepare('INSERT INTO visits (sid, vid, uid, name, started, last, online, playing, hands, variants, device) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(s, v, name ? 1 : null, name, st, st + on * 1000, on, pl, h, '16', 'phone');
    await recordBeat(db, cleanBeat(beat(), NOW)!, { ip: '', country: null }, env(), NOW); // 建表
    db.raw.exec('DELETE FROM visits');
    add('vis-aaaaaaaa', 's-a1', NOW - 2 * H, 600, 300, 2, '老大'); // 今天北京 10 点
    add('vis-aaaaaaaa', 's-a2', NOW - 3 * D, 1200, 900, 4, '老大'); // 3 天前：回头客
    add('vis-bbbbbbbb', 's-b1', NOW - 1 * H, 300, 0, 0); // 今天 11 点
    add('vis-cccccccc', 's-c1', NOW - 20 * D, 60, 0, 0); // 20 天前
    add('vis-dddddddd', 's-d1', NOW - 100 * D, 60, 0, 0); // 过了 90 天
  }
  it('今天、7 天、30 天的访客和会话；人均时长按访客算', async () => {
    await seed();
    const today = Math.floor((NOW + 8 * H) / D) * D - 8 * H;
    expect(await totals(db, today)).toEqual({ visitors: 2, sessions: 2, online: 900, playing: 300, hands: 2 });
    expect(await totals(db, NOW - 7 * D)).toMatchObject({ visitors: 2, sessions: 3, hands: 6 });
    expect(await totals(db, NOW - 30 * D)).toMatchObject({ visitors: 3, sessions: 4 });
  });
  it('按北京时间分小时；回头客是两天以上来过的', async () => {
    await seed();
    const h = await hourly(db, NOW - 30 * D);
    expect(h[10]).toBeGreaterThanOrEqual(1);
    expect(h[11]).toBe(1);
    expect(await returning(db, NOW - 30 * D)).toEqual({ visitors: 3, returning: 1 });
  });
  it('访客明细：登录过的显示账号名，合计时长和局数；CSV 防公式注入', async () => {
    await seed();
    const rows = await visitors(db, NOW - 90 * D, 100);
    expect(rows.map((r) => r.vid)).toEqual(['vis-bbbbbbbb', 'vis-aaaaaaaa', 'vis-cccccccc']);
    expect(rows[1]).toMatchObject({ name: '老大', sessions: 2, online: 1800, playing: 1200, hands: 6 });
    const c = csv([{ ...rows[0], name: '=HYPERLINK("x")' }]);
    expect(c).toContain(`"'=HYPERLINK(""x"")"`);
  });
  it('打开管理页时清掉 90 天前的', async () => {
    await seed();
    const U = 'https://mahjong.example';
    const body = new URLSearchParams({ p: 'test-admin-pass' });
    const r = await adminApi(new Request(U + '/admin/stats', { method: 'POST', body, headers: { Origin: U, 'Content-Type': 'application/x-www-form-urlencoded' } }), env(), new URL(U + '/admin/stats'));
    const cookie = r.headers.get('Set-Cookie')!.split(';')[0];
    await adminApi(new Request(U + '/admin/stats', { headers: { Cookie: cookie } }), env(), new URL(U + '/admin/stats'));
    const left = db.raw.prepare('SELECT vid FROM visits').all().map((x: any) => x.vid);
    expect(left).not.toContain('vis-dddddddd');
    expect(left).toContain('vis-cccccccc');
  });
});

describe('前端计时（src/client/stats.ts）', () => {
  const view = (o: Record<string, unknown> = {}) => ({ me: 0, code: '12345', handNo: 1, stage: 'playing', tiles: 16, wilds: true, game: { phase: 'play' }, ...o });
  it('在线按看得见的时间算；打牌只算坐在桌上、牌局进行中；后台那段（一拍超过 10 秒）最多算 10 秒', () => {
    let s = loadSession(NOW, null);
    s = step(s, view(), false, true, NOW + 2000);
    expect(s.on).toBe(2); expect(s.pl).toBe(2);
    s = step(s, view({ stage: 'lobby', game: null }), false, true, NOW + 4000);
    expect(s.on).toBe(4); expect(s.pl).toBe(2);
    s = step(s, view(), false, false, NOW + 6000); // 切到后台
    expect(s.on).toBe(4);
    s = step(s, view(), false, true, NOW + 3_606_000); // 电脑睡了一小时
    expect(s.on).toBe(14); expect(s.pl).toBe(12);
    s = step(s, view(), true, true, NOW + 3_608_000); // 观战不算打牌
    expect(s.pl).toBe(12);
  });
  it('一局出结果记一次（重复的状态不重复记），观战不记；玩法记 16/13、无赖子', () => {
    let s = loadSession(NOW, null);
    const done = (n: number, o: Record<string, unknown> = {}) => view({ handNo: n, game: { phase: 'over', result: { type: 'win' } }, ...o });
    const play = (n: number, o: Record<string, unknown> = {}) => view({ handNo: n, ...o });
    s = step(s, play(1), false, true, NOW + 500);
    s = step(s, done(1), false, true, NOW + 1000);
    s = step(s, done(1), false, true, NOW + 2000);
    expect(s.h).toBe(1);
    s = step(s, play(2, { tiles: 13, wilds: false }), false, true, NOW + 2500);
    s = step(s, done(2, { tiles: 13, wilds: false }), false, true, NOW + 3000);
    expect(s.h).toBe(2);
    expect(s.va.sort()).toEqual(['13', '16', 'nw']);
    s = step(s, play(3), true, true, NOW + 3500);
    s = step(s, done(3), true, true, NOW + 4000);
    expect(s.h).toBe(2);
  });
  it('同一个标签页 30 分钟内接着同一个会话（自动更新刷新页面不算新会话），隔久了开新的', () => {
    const a = loadSession(NOW, null);
    const raw = JSON.stringify({ ...a, t: NOW + 60_000, on: 50 });
    expect(loadSession(NOW + 120_000, raw)).toMatchObject({ s: a.s, on: 50 });
    expect(loadSession(NOW + 60_000 + 31 * 60_000, raw).s).not.toBe(a.s);
    expect(loadSession(NOW, '{broken').s).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
  });
  it('设备：没触屏是电脑，短边小于 600 是手机，否则平板', () => {
    expect(deviceType(0, 1366, 820)).toBe('desktop');
    expect(deviceType(5, 390, 844)).toBe('phone');
    expect(deviceType(5, 1024, 1366)).toBe('tablet');
  });
});

describe('找虫修正（12-13 第一轮）', () => {
  const U = 'https://mahjong.example';
  const post = (b: object, h: Record<string, string> = {}) => visitApi(new Request(U + '/api/visit', { method: 'POST', body: JSON.stringify(b), headers: { Origin: U, ...h } }), env(), new URL(U + '/api/visit'), async () => ({ uid: 3, name: '小王' }));
  it('#1 登录晚到：首拍刚发，紧跟着带账号的那拍不被 20 秒限流吞掉', async () => {
    const st = Date.now() - 5000;
    await post({ ...beat(), st, on: 1 });
    await post({ ...beat(), st, on: 2, who: true });
    expect(db.raw.prepare('SELECT uid, name FROM visits').get()).toEqual({ uid: 3, name: '小王' });
  });
  it('切走那拍（beacon）离上一拍不到 20 秒也收', async () => {
    const st = Date.now() - 5000;
    await post({ ...beat(), st, on: 1 });
    await post({ ...beat(), st, on: 4, bk: true });
    expect(db.raw.prepare('SELECT online FROM visits').get()).toEqual({ online: 4 });
  });
  it('#4 晚到的旧拍不把玩法改少', async () => {
    await recordBeat(db, cleanBeat(beat({ va: ['16', 'nw'] }), NOW)!, { ip: '', country: null }, env(), NOW);
    await recordBeat(db, cleanBeat(beat({ va: ['16'] }), NOW + 1000)!, { ip: '', country: null }, env(), NOW + 1000);
    expect(db.raw.prepare('SELECT variants FROM visits').get()).toEqual({ variants: '16,nw' });
  });
  it('#5 明细的设备、地区、账号名取最近一次的，不是按字母最大', async () => {
    await recordBeat(db, cleanBeat(beat({ s: 'session-old1', dv: 'phone', who: true }), NOW - 3_600_000)!, { ip: '', country: 'US', account: async () => ({ uid: 1, name: 'Zed' }) }, env(), NOW - 3_600_000);
    await recordBeat(db, cleanBeat(beat({ s: 'session-new1', dv: 'desktop' }), NOW)!, { ip: '', country: 'CN' }, env(), NOW);
    const [r] = await visitors(db, NOW - 86_400_000, 10);
    expect(r).toMatchObject({ device: 'desktop', country: 'CN', name: 'Zed', sessions: 2 });
  });
  it('#6 回头客算保留的全部记录：40 天前来过、今天又来，算回头客', async () => {
    const D = 86_400_000;
    await recordBeat(db, cleanBeat(beat(), NOW)!, { ip: '', country: null }, env(), NOW);
    db.raw.prepare('INSERT INTO visits (sid, vid, started, last) VALUES (?,?,?,?)').run('session-0ld0', 'visitor-aaaa', NOW - 40 * D, NOW - 40 * D + 1000);
    expect(await returning(db, NOW - 30 * D)).toEqual({ visitors: 1, returning: 1 });
  });
  it('#7 库出错时 /api/visit 不抛 500（这一拍丢掉，回 202）', async () => {
    const broken = { prepare() { throw new Error('D1_ERROR: busy'); }, batch: async () => { throw new Error('D1_ERROR: busy'); } } as any;
    resetStatsSchema();
    const r = await visitApi(new Request(U + '/api/visit', { method: 'POST', body: JSON.stringify({ ...beat(), st: Date.now() - 1000 }), headers: { Origin: U } }), { STATS: broken } as any, new URL(U + '/api/visit'));
    expect(r.status).toBe(202);
  });
  it('管理页响应带 X-Frame-Options: DENY；CSV 也防 tab 开头的公式', async () => {
    const r = await adminApi(new Request(U + '/admin/stats'), env(), new URL(U + '/admin/stats'));
    expect(r.headers.get('X-Frame-Options')).toBe('DENY');
    expect(csv([{ vid: '\t=1+1', name: null, first: NOW, last: NOW, sessions: 1, online: 0, playing: 0, hands: 0, device: null, country: null, standalone: 0 }])).toContain(`"'\t=1+1"`);
  });
  it('#2 中途进来正好停在结算页、或在结算页开的新会话：不记局；看着这局打过才记', () => {
    const v = (o: Record<string, unknown>) => ({ me: 1, code: '22222', handNo: 5, stage: 'playing', tiles: 16, wilds: true, ...o });
    let s = loadSession(NOW, null);
    s = step(s, v({ game: { phase: 'over', result: { type: 'win' } } }), false, true, NOW + 1000);
    expect(s.h).toBe(0);
    s = step(s, v({ handNo: 6, game: { phase: 'play' } }), false, true, NOW + 2000);
    s = step(s, v({ handNo: 6, game: { phase: 'over', result: { type: 'draw' } } }), false, true, NOW + 3000);
    expect(s.h).toBe(1);
    // 刷新页面：会话从 sessionStorage 接回来，这局还是记得打过
    const back = loadSession(NOW + 4000, JSON.stringify({ ...s, pk: '22222:7', t: NOW + 3500 }));
    expect(step(back, v({ handNo: 7, game: { phase: 'over', result: { type: 'win' } } }), false, true, NOW + 5000).h).toBe(2);
  });
});

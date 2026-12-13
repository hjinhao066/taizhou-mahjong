// 隐藏的访问和游玩统计（老大 12-13）：玩家看不到，只有老大用管理口令在 /admin/stats 看。
// 存 D1（不占 Durable Object 的写入额度）：每个会话一行，开始、每 5 分钟心跳、结束都写同一行（upsert），保留 90 天。
// IP 只存加盐哈希（盐是 wrangler secret IP_SALT，没配就不存），不存原始 IP。
// Workers Analytics Engine 没用：免费计划能写，但读只能走账号 API 令牌的 SQL API，本地 wrangler dev 也测不了。

import { cleanWish } from '../theme-wish';

export interface StatsEnv {
  STATS?: D1Database;
  ADMIN_PASS?: string;
  IP_SALT?: string;
}

const DAY = 86_400_000;
const KEEP_DAYS = 90;
const TZ = 8 * 3_600_000; // 老大和玩家都在国内：按北京时间分日、分小时
const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
const VARIANTS = ['16', '13', 'nw', 'ddz'] as const;
const DEVICES = ['phone', 'tablet', 'desktop'] as const;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS theme_wishes (id TEXT PRIMARY KEY, at INTEGER NOT NULL, text TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS wishes_at ON theme_wishes(at)',
  `CREATE TABLE IF NOT EXISTS visits (
    sid TEXT PRIMARY KEY, vid TEXT NOT NULL, uid INTEGER, name TEXT, iph TEXT, country TEXT, device TEXT,
    standalone INTEGER NOT NULL DEFAULT 0, started INTEGER NOT NULL, last INTEGER NOT NULL,
    online INTEGER NOT NULL DEFAULT 0, playing INTEGER NOT NULL DEFAULT 0, hands INTEGER NOT NULL DEFAULT 0,
    variants TEXT NOT NULL DEFAULT '', ended INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS visits_last ON visits(last)',
  'CREATE INDEX IF NOT EXISTS visits_vid ON visits(vid, last)',
];
let ready: Promise<unknown> | null = null;
function schema(db: D1Database) {
  ready ??= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { ready = null; throw e; });
  return ready;
}
/** 测试用：换一个库时重新建表 */
export function resetStatsSchema() { ready = null; }

// ---------- 记录：POST /api/visit ----------
export interface Beat {
  v: string; s: string; st: number; on: number; pl: number; h: number;
  va: string[]; sa: boolean; dv: string; who?: boolean; end?: boolean; bk?: boolean;
}
const int = (x: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.floor(Number(x)) || 0));

/** 客户端发来的一拍：认不出的字段丢掉，数字夹在合理范围里。返回 null 表示整条不收 */
export function cleanBeat(b: any, now: number): Beat | null {
  if (!b || typeof b !== 'object' || !ID_RE.test(String(b.v)) || !ID_RE.test(String(b.s))) return null;
  const st = int(b.st, now - 2 * DAY, now);
  const span = Math.floor((now - st) / 1000) + 60;
  const on = int(b.on, 0, Math.min(span, 86_400));
  return {
    v: String(b.v), s: String(b.s), st, on, pl: int(b.pl, 0, on), h: int(b.h, 0, 500),
    va: Array.isArray(b.va) ? VARIANTS.filter((x) => b.va.includes(x)) : [],
    sa: b.sa === true, dv: (DEVICES as readonly string[]).includes(b.dv) ? b.dv : 'desktop',
    who: b.who === true, end: b.end === true, bk: b.bk === true,
  };
}

async function sha(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** IP 的加盐哈希（前 20 位十六进制，够区分、反推不回去）；没配盐就不存 */
export async function ipHash(ip: string, salt?: string): Promise<string | null> {
  return salt && ip ? (await sha(salt + '|' + ip)).slice(0, 20) : null;
}

// 防刷：同一个会话 20 秒内只写一次；页面要走时的拍子（切走、关掉，两拍挨着发）和报账号的那拍不受这条限（不然账号、最后一段时长会被吞）。
// 同一个 IP 每分钟最多 30 次，这条谁都受。
// 内存里记，按 isolate 算，够挡手抖和脚本
const lastBySid = new Map<string, number>();
const perIp = new Map<string, { n: number; t0: number }>();
export function throttled(sid: string, ipKey: string, urgent: boolean, now: number): boolean {
  if (lastBySid.size > 20_000) lastBySid.clear();
  if (perIp.size > 20_000) perIp.clear();
  const last = lastBySid.get(sid) ?? 0;
  if (!urgent && now - last < 20_000) return true;
  const c = perIp.get(ipKey);
  if (c && now - c.t0 < 60_000) { if (c.n >= 30) return true; c.n++; } else perIp.set(ipKey, { n: 1, t0: now });
  lastBySid.set(sid, now);
  return false;
}
export function resetThrottle() { lastBySid.clear(); perIp.clear(); wishRate.clear(); }

export interface VisitCtx { ip: string; country: string | null; account?: () => Promise<{ uid: number; name: string } | null> }

/** 写一拍。同一个会话 id 只能由同一个访客 id 更新（别人猜到会话 id 也改不了）；时长、局数只增不减 */
export async function recordBeat(db: D1Database, b: Beat, c: VisitCtx, env: StatsEnv, now: number): Promise<void> {
  await schema(db);
  const who = b.who && c.account ? await c.account().catch(() => null) : null;
  const iph = await ipHash(c.ip, env.IP_SALT);
  await db.prepare(`INSERT INTO visits (sid, vid, uid, name, iph, country, device, standalone, started, last, online, playing, hands, variants, ended)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
    ON CONFLICT(sid) DO UPDATE SET last = excluded.last, online = MAX(online, excluded.online), playing = MAX(playing, excluded.playing),
      hands = MAX(hands, excluded.hands), variants = CASE WHEN length(excluded.variants) >= length(variants) THEN excluded.variants ELSE variants END, standalone = MAX(standalone, excluded.standalone),
      uid = COALESCE(excluded.uid, uid), name = COALESCE(excluded.name, name), iph = COALESCE(excluded.iph, iph),
      country = COALESCE(excluded.country, country), ended = MAX(ended, excluded.ended)
    WHERE visits.vid = excluded.vid`)
    .bind(b.s, b.v, who?.uid ?? null, who?.name ?? null, iph, c.country, b.dv, b.sa ? 1 : 0, b.st, now, b.on, b.pl, b.h, b.va.join(','), b.end ? 1 : 0)
    .run();
  // 顺手清 90 天前的（百分之一的写入顺带做，管理页打开时也做）
  if (Math.random() < 0.01) await prune(db, now);
}
async function prune(db: D1Database, now: number) {
  await db.prepare('DELETE FROM theme_wishes WHERE at < ?1').bind(now - KEEP_DAYS * DAY).run();
  await db.prepare('DELETE FROM visits WHERE last < ?1').bind(now - KEEP_DAYS * DAY).run();
}

export async function visitApi(req: Request, env: StatsEnv, url: URL, account?: () => Promise<{ uid: number; name: string } | null>): Promise<Response> {
  const no = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST') return no(405);
  // 别的网站的页面不能往这里写（浏览器的 POST 都带 Origin）；没带 Origin 的（个别浏览器的 sendBeacon、脚本）照收，脚本反正能伪造 Origin
  const origin = req.headers.get('Origin');
  if (origin && origin !== url.origin) return no(403);
  if (req.headers.get('Sec-Fetch-Site') === 'cross-site') return no(403);
  if (!env.STATS) return no(204); // 没绑库：统计关着，页面照常
  const text = await req.text();
  if (text.length > 2000) return no(413);
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return no(400); }
  const now = Date.now();
  const b = cleanBeat(raw, now);
  if (!b) return no(400);
  const ip = req.headers.get('CF-Connecting-IP') ?? '';
  if (throttled(b.s, ip || 'local', !!(b.end || b.bk || b.who), now)) return no(204);
  const cc = (req as any).cf?.country;
  try {
    await recordBeat(env.STATS, b, { ip, country: typeof cc === 'string' && /^[A-Z0-9]{2}$/.test(cc) ? cc : null, account }, env, now);
  } catch (e) {
    // 库忙、超额度：这一拍丢了就丢了（下一拍会带上累计的时长），不报 500
    console.warn('visit: write failed', String(e).slice(0, 200));
    return no(202);
  }
  return no(204);
}

// 主题许愿不关联牌局、访客和账号。重复提交复用随机请求号，数据库唯一键兜底。
const wishRate = new Map<string, { start: number; count: number }>();
export async function themeWishApi(req: Request, env: StatsEnv, url: URL): Promise<Response> {
  const reply = (status: number) => new Response(null, {status, headers: { 'Cache-Control': 'no-store' }});
  if (req.method !== 'POST') return reply(405);
  if (req.headers.get('Origin') !== url.origin || req.headers.get('Sec-Fetch-Site') === 'cross-site') return reply(403);
  if (!env.STATS || !env.ADMIN_PASS) return reply(503);
  if (req.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return reply(415);
  if (Number(req.headers.get('Content-Length')) > 2048) return reply(413);
  let data: {id?: unknown; text?: unknown};
  try {
    const body = await req.text();
    if (body.length > 2048) return reply(413);
    data = JSON.parse(body);
  } catch { return reply(400); }
  const text = cleanWish(data?.text);
  if (!text || typeof data?.id !== 'string' || !/^[\w-]{16,40}$/.test(data.id)) return reply(400);
  const now = Date.now();
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  let window = wishRate.get(ip);
  if (!window || now - window.start >= 60_000) {
    if (wishRate.size >= 4096) wishRate.delete(wishRate.keys().next().value!);
    window = { start: now, count: 0 };
    wishRate.set(ip, window);
  }
  if (++window.count > 6) return reply(429);
  try {
    await schema(env.STATS);
    const db = env.STATS;
    const result = await db.prepare('INSERT INTO theme_wishes (id, at, text) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING')
      .bind(data.id, now, text).run();
    if (result.meta?.changes !== 1) {
      const row = await db.prepare('SELECT text FROM theme_wishes WHERE id = ?').bind(data.id).first<{ text: string }>();
      if (!row) return reply(503);
      if (row.text !== text) return reply(409);
    }
    return reply(204);
  } catch { return reply(503); }
}

// ---------- 管理页：/admin/stats ----------
const COOKIE = 'mj_admin';
const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
}
/** 两个串比较不因为前面几位对上就早退（先各算一遍 HMAC 再比） */
async function same(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hmac('cmp', a), hmac('cmp', b)]);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.min(x.length, y.length); i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
async function adminCookie(pass: string, now: number): Promise<string> {
  const exp = now + 7 * DAY;
  return `${exp}.${await hmac(pass, 'admin|' + exp)}`;
}
async function isAdmin(req: Request, pass: string, now: number): Promise<boolean> {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([A-Za-z0-9_-]+)`).exec(req.headers.get('Cookie') ?? '');
  if (!m || Number(m[1]) < now) return false;
  return same(m[2], await hmac(pass, 'admin|' + m[1]));
}
// 口令输错：同一个 IP 10 分钟最多 5 次
const fails = new Map<string, { n: number; t0: number }>();
export function resetAdminFails() { fails.clear(); }

const HEAD = {
  'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin', // no-referrer 会让浏览器的表单 POST 带 Origin: null，同源校验就过不了
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const html = (body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>统计</title><style>${CSS}</style></head><body>${body}</body></html>`,
    { status, headers: { ...HEAD, 'Content-Type': 'text/html; charset=utf-8', ...extra } });

export async function adminApi(req: Request, env: StatsEnv, url: URL): Promise<Response> {
  // 没配管理口令：当没有这个页面
  if (!env.ADMIN_PASS) return new Response('Not found', { status: 404, headers: HEAD });
  const now = Date.now();
  const pass = env.ADMIN_PASS;
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  if (req.method === 'POST' && url.pathname === '/admin/stats') {
    const ipKey = req.headers.get('CF-Connecting-IP') ?? 'local';
    const f = fails.get(ipKey);
    if (f && now - f.t0 < 600_000 && f.n >= 5) return html(loginPage('输错太多次，10 分钟后再试'), 429);
    const origin = req.headers.get('Origin');
    if (origin && origin !== url.origin) return html(loginPage(''), 403);
    const form = await req.formData().catch(() => null);
    const p = String(form?.get('p') ?? '').slice(0, 200);
    if (!(await same(p, pass))) {
      if (f && now - f.t0 < 600_000) f.n++; else fails.set(ipKey, { n: 1, t0: now });
      return html(loginPage('口令不对'), 401);
    }
    fails.delete(ipKey);
    return new Response(null, { status: 303, headers: { ...HEAD, Location: '/admin/stats', 'Set-Cookie': `${COOKIE}=${await adminCookie(pass, now)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${7 * 86400}${secure}` } });
  }
  if (req.method === 'POST' && url.pathname === '/admin/logout') {
    return new Response(null, { status: 303, headers: { ...HEAD, Location: '/admin/stats', 'Set-Cookie': `${COOKIE}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure}` } });
  }
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: HEAD });
  const ok = await isAdmin(req, pass, now);
  if (url.pathname === '/admin/stats.csv') {
    if (!ok) return new Response('Unauthorized', { status: 401, headers: HEAD });
    if (!env.STATS) return new Response('no db', { status: 503, headers: HEAD });
    const rows = await visitors(env.STATS, now - KEEP_DAYS * DAY, 100_000);
    return new Response('﻿' + csv(rows), { headers: { ...HEAD, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="mahjong-visitors-${day(now)}.csv"` } });
  }
  if (url.pathname !== '/admin/stats') return new Response('Not found', { status: 404, headers: HEAD });
  if (!ok) return html(loginPage(''));
  if (!env.STATS) return html('<main><h1>统计</h1><p>没绑 D1 库（STATS），统计关着。</p></main>');
  await schema(env.STATS);
  await prune(env.STATS, now);
  return html(await statsPage(env.STATS, now, Number(url.searchParams.get('before'))));
}

// ---------- 查询 ----------
export interface Totals { visitors: number; sessions: number; online: number; playing: number; hands: number }
export interface VisitorRow { vid: string; name: string | null; first: number; last: number; sessions: number; online: number; playing: number; hands: number; device: string | null; country: string | null; standalone: number }

const startOfDay = (now: number) => Math.floor((now + TZ) / DAY) * DAY - TZ;
export async function totals(db: D1Database, since: number): Promise<Totals> {
  const r = await db.prepare('SELECT COUNT(DISTINCT vid) AS visitors, COUNT(*) AS sessions, COALESCE(SUM(online),0) AS online, COALESCE(SUM(playing),0) AS playing, COALESCE(SUM(hands),0) AS hands FROM visits WHERE last >= ?1').bind(since).first<Totals>();
  return { visitors: Number(r?.visitors ?? 0), sessions: Number(r?.sessions ?? 0), online: Number(r?.online ?? 0), playing: Number(r?.playing ?? 0), hands: Number(r?.hands ?? 0) };
}
/** 按北京时间的小时数会话进来的次数（0–23） */
export async function hourly(db: D1Database, since: number): Promise<number[]> {
  const { results } = await db.prepare(`SELECT ((started + ${TZ}) / 3600000) % 24 AS h, COUNT(*) AS n FROM visits WHERE last >= ?1 GROUP BY h`).bind(since).all<{ h: number; n: number }>();
  const out = Array<number>(24).fill(0);
  for (const r of results ?? []) out[Number(r.h)] = Number(r.n);
  return out;
}
/** 回头客：这段时间里来过的人里，在两天以上（北京时间，算保留的 90 天全部记录）来过的占比 */
export async function returning(db: D1Database, since: number): Promise<{ visitors: number; returning: number }> {
  const r = await db.prepare(`SELECT COUNT(*) AS visitors, COALESCE(SUM(CASE WHEN d > 1 THEN 1 ELSE 0 END),0) AS ret FROM
    (SELECT vid, COUNT(DISTINCT (started + ${TZ}) / ${DAY}) AS d FROM visits WHERE vid IN (SELECT vid FROM visits WHERE last >= ?1) GROUP BY vid)`).bind(since).first<{ visitors: number; ret: number }>();
  return { visitors: Number(r?.visitors ?? 0), returning: Number(r?.ret ?? 0) };
}
export async function breakdown(db: D1Database, since: number, col: 'device' | 'country' | 'standalone'): Promise<[string, number][]> {
  const { results } = await db.prepare(`SELECT ${col} AS k, COUNT(DISTINCT vid) AS n FROM visits WHERE last >= ?1 GROUP BY ${col} ORDER BY n DESC LIMIT 12`).bind(since).all<{ k: unknown; n: number }>();
  return (results ?? []).map((r) => [String(r.k ?? '—'), Number(r.n)]);
}
export async function variantCounts(db: D1Database, since: number): Promise<Record<string, number>> {
  const { results } = await db.prepare(`SELECT variants AS v, COUNT(*) AS n FROM visits WHERE last >= ?1 AND variants != '' GROUP BY variants`).bind(since).all<{ v: string; n: number }>();
  const out: Record<string, number> = { '16': 0, '13': 0, nw: 0, ddz: 0 };
  for (const r of results ?? []) for (const k of String(r.v).split(',')) if (k in out) out[k] += Number(r.n);
  return out;
}
/** 每个访客一行：账号名、设备、地区取最近一次的（账号名取最近一次登录着的） */
export async function visitors(db: D1Database, since: number, limit: number): Promise<VisitorRow[]> {
  const latest = (col: string, extra = '') => `(SELECT ${col} FROM visits v2 WHERE v2.vid = g.vid${extra} ORDER BY v2.last DESC LIMIT 1)`;
  const { results } = await db.prepare(`SELECT vid, ${latest('name', ' AND v2.name IS NOT NULL')} AS name, first, last, sessions, online, playing, hands,
      ${latest('device')} AS device, ${latest('country', ' AND v2.country IS NOT NULL')} AS country, standalone FROM
    (SELECT vid, MIN(started) AS first, MAX(last) AS last, COUNT(*) AS sessions, SUM(online) AS online, SUM(playing) AS playing, SUM(hands) AS hands,
      MAX(standalone) AS standalone FROM visits WHERE last >= ?1 GROUP BY vid ORDER BY last DESC LIMIT ?2) AS g ORDER BY last DESC`).bind(since, limit).all<VisitorRow>();
  return (results ?? []).map((r) => ({ ...r, first: Number(r.first), last: Number(r.last), sessions: Number(r.sessions), online: Number(r.online), playing: Number(r.playing), hands: Number(r.hands), standalone: Number(r.standalone) }));
}

// ---------- 页面 ----------
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const pad = (n: number) => String(n).padStart(2, '0');
function bj(ms: number) { const d = new Date(ms + TZ); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; }
const day = (ms: number) => bj(ms).slice(0, 10);
export function dur(sec: number): string {
  sec = Math.round(sec);
  if (sec < 60) return `${sec} 秒`;
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}
const DEV: Record<string, string> = { phone: '手机', tablet: '平板', desktop: '电脑' };

function loginPage(err: string) {
  return `<main class="login"><h1>统计</h1><form method="post" action="/admin/stats"><label>管理口令<input type="password" name="p" autocomplete="current-password" required autofocus></label>${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}<button type="submit">进入</button></form></main>`;
}

async function wishList(db: D1Database, before: number) {
  const older = Number.isSafeInteger(before) && before > 0;
  const q = db.prepare('SELECT rowid AS cursor, at, text FROM theme_wishes ' +
    (older ? 'WHERE rowid < ? ' : '') + 'ORDER BY rowid DESC LIMIT 21');
  const {results} = await (older ? q.bind(before) : q).all<{cursor: number; at: number; text: string}>();
  const rows = results.slice(0,20).map(r => `<li><time class="muted">${bj(r.at)}</time><span dir="auto">${esc(r.text)}</span></li>`);
  const more = results.length > 20 ? `<a href="/admin/stats?before=${results[19].cursor}#theme-wishes">更早的许愿</a>` : '';
  const back = older ? '<a href="/admin/stats#theme-wishes">最新许愿</a>' : '';
  return `<details id="theme-wishes" class="card wide"${older || rows.length ? ' open' : ''}><summary>主题许愿</summary>
    ${rows.length ? `<ul>${rows.join('')}</ul>` : '<p>还没有收到许愿</p>'}${back}${more}</details>`;
}

async function statsPage(db: D1Database, now: number, before: number): Promise<string> {
  const today = startOfDay(now);
  const [t1, t7, t30, hrs, ret, dev, cc, sa, va, rows, wishes] = await Promise.all([
    totals(db, today), totals(db, now - 7 * DAY), totals(db, now - 30 * DAY), hourly(db, now - 30 * DAY), returning(db, now - 30 * DAY),
    breakdown(db, now - 30 * DAY, 'device'), breakdown(db, now - 30 * DAY, 'country'), breakdown(db, now - 30 * DAY, 'standalone'),
    variantCounts(db, now - 30 * DAY), visitors(db, now - KEEP_DAYS * DAY, 500), wishList(db, before),
  ]);
  const card = (label: string, t: Totals) => `<section class="card"><h2>${label}</h2>
    <div class="kpis"><div><b>${t.visitors}</b><span>访客</span></div><div><b>${t.sessions}</b><span>会话</span></div><div><b>${t.hands}</b><span>局数</span></div></div>
    <dl><dt>人均在线</dt><dd>${t.visitors ? dur(t.online / t.visitors) : '—'}</dd><dt>人均打牌</dt><dd>${t.visitors ? dur(t.playing / t.visitors) : '—'}</dd></dl></section>`;
  const max = Math.max(1, ...hrs);
  const bars = hrs.map((n, h) => `<div class="bar" title="${h} 点：${n} 次"><i style="height:${Math.round((n / max) * 100)}%"></i><span>${h}</span></div>`).join('');
  const list = (pairs: [string, number][], f: (k: string) => string = (k) => k) => pairs.length ? pairs.map(([k, n]) => `<li><span>${esc(f(k))}</span><b>${n}</b></li>`).join('') : '<li class="muted">暂无</li>';
  const pct = ret.visitors ? Math.round((ret.returning / ret.visitors) * 100) : 0;
  const trs = rows.map((r) => `<tr><td>${r.name ? `<b>${esc(r.name)}</b>` : `<code>${esc(r.vid.slice(0, 10))}</code>`}</td><td>${bj(r.first)}</td><td>${bj(r.last)}</td><td class="n">${r.sessions}</td><td class="n">${dur(r.online)}</td><td class="n">${dur(r.playing)}</td><td class="n">${r.hands}</td><td>${esc(DEV[r.device ?? ''] ?? '—')}${r.standalone ? ' · 主屏幕' : ''}</td><td>${esc(r.country ?? '—')}</td></tr>`).join('');
  return `<main><header><h1>统计</h1><span class="muted">北京时间 ${bj(now)} · 保留 ${KEEP_DAYS} 天</span><a class="btn" href="/admin/stats.csv">导出 CSV</a><form method="post" action="/admin/logout"><button type="submit" class="ghost">退出</button></form></header>
  ${wishes}
  <div class="cards">${card('今天', t1)}${card('近 7 天', t7)}${card('近 30 天', t30)}</div>
  <div class="cards">
    <section class="card"><h2>回头客（近 30 天）</h2><div class="kpis"><div><b>${pct}%</b><span>${ret.returning} / ${ret.visitors} 人两天以上来过</span></div></div></section>
    <section class="card"><h2>设备（近 30 天，按人）</h2><ul class="kv">${list(dev, (k) => DEV[k] ?? k)}</ul></section>
    <section class="card"><h2>打开方式</h2><ul class="kv">${list(sa, (k) => (k === '1' ? '主屏幕应用' : '浏览器'))}</ul></section>
    <section class="card"><h2>国家或地区</h2><ul class="kv">${list(cc)}</ul></section>
    <section class="card"><h2>玩法（会话数）</h2><ul class="kv"><li><span>16 张</span><b>${va['16']}</b></li><li><span>13 张</span><b>${va['13']}</b></li><li><span>无赖子</span><b>${va.nw}</b></li><li><span>斗地主</span><b>${va.ddz}</b></li></ul></section>
  </div>
  <section class="card wide"><h2>按小时（近 30 天，会话开始时间）</h2><div class="hours">${bars}</div></section>
  <section class="card wide"><h2>访客明细（最近 ${rows.length} 人）</h2><div class="tw"><table><thead><tr><th>访客</th><th>首次</th><th>最近</th><th>会话</th><th>总在线</th><th>总打牌</th><th>局数</th><th>设备</th><th>地区</th></tr></thead><tbody>${trs || '<tr><td colspan="9" class="muted">暂无</td></tr>'}</tbody></table></div></section></main>`;
}

export function csv(rows: VisitorRow[]): string {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n\r\t]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"` : s; };
  const head = ['visitor_id', 'account', 'first_seen_bj', 'last_seen_bj', 'sessions', 'online_sec', 'playing_sec', 'hands', 'device', 'country', 'home_screen'];
  return [head.join(','), ...rows.map((r) => [r.vid, r.name ?? '', bj(r.first), bj(r.last), r.sessions, r.online, r.playing, r.hands, r.device ?? '', r.country ?? '', r.standalone ? 1 : 0].map(q).join(','))].join('\r\n') + '\r\n';
}

const CSS = `:root{color-scheme:light dark;--bg:#F4EFE3;--card:#FFFDF7;--ink:#2B2014;--mut:#7A6A50;--line:#E3D8C2;--acc:#1F6B45}
@media (prefers-color-scheme:dark){:root{--bg:#121A16;--card:#1B2A22;--ink:#F1ECDF;--mut:#A9B9AF;--line:#2E4237;--acc:#6BD49A}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif}
main{max-width:1200px;margin:0 auto;padding:20px 16px 40px}header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}h1{margin:0;font-size:22px}
h2{margin:0 0 10px;font-size:14px;color:var(--mut);font-weight:600}.muted{color:var(--mut)}header .muted{flex:1}
#theme-wishes summary{cursor:pointer;font-weight:700;padding:8px 0}#theme-wishes ul{margin:0;padding:0;list-style:none}#theme-wishes li{display:flex;gap:4px 16px;flex-wrap:wrap;border-top:1px solid var(--line);padding:10px 0}#theme-wishes span{white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}#theme-wishes a{display:inline-block;margin-right:16px;color:var(--acc);padding:12px 0}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:12px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}.wide{margin-bottom:12px}
.kpis{display:flex;gap:18px}.kpis b{display:block;font-size:26px;line-height:1.2;font-variant-numeric:tabular-nums}.kpis span{color:var(--mut);font-size:12px}
dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:10px 0 0}dt{color:var(--mut)}dd{margin:0;font-variant-numeric:tabular-nums}
.kv{list-style:none;margin:0;padding:0}.kv li{display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dashed var(--line)}.kv li:last-child{border:0}
.hours{display:grid;grid-template-columns:repeat(24,1fr);gap:4px;height:140px;align-items:end}.bar{display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end}
.bar i{display:block;width:100%;background:var(--acc);border-radius:3px 3px 0 0;min-height:1px}.bar span{font-size:11px;color:var(--mut)}
.tw{overflow-x:auto}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap}th{color:var(--mut);font-weight:600}td.n{text-align:right}
code{font-size:12px}.btn,button{display:inline-flex;align-items:center;min-height:36px;padding:0 14px;border-radius:8px;border:1px solid var(--acc);background:var(--acc);color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
button.ghost{background:transparent;color:var(--ink);border-color:var(--line)}
.login{max-width:360px;margin:12vh auto}.login form{display:grid;gap:12px}.login label{display:grid;gap:6px}.login input{min-height:44px;font-size:16px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink)}.err{color:#C0392B;margin:0}`;

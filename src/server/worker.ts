// Cloudflare Worker 入口 + Durable Object（一个 DO 分片装很多桌，WebSocket Hibernation）+ 全局花费闸
import { adminApi, themeWishApi, visitApi, type StatsEnv } from './stats';
import { DurableObject } from 'cloudflare:workers';
import { AV_MAX_BYTES, AccountStore, imageType, type AuthResult, type PlayRecord, SESSION_DAYS } from './accounts';
import { MAX_NAME, PassGate, Room, cleanName, type Acct, type ClientMsg, type ModelEntry, type RoomData, type RoomIO, type ThinkReq, type ThinkRes } from './room';
import { cryptoRandom } from '../engine/tiles';
import { DdzRoom, type DdzClientMsg, type DdzRoomData } from './ddzRoom';
import { DEFAULT_RULES, DEFAULT_TIMING, type TimingConfig } from '../engine/config';
import { MODELS, resolveModel, worstCost } from './ai/catalog';
import { callModel, hasKey, type Keys } from './ai/providers';
import { parseReply, personaPrompt, systemPrompt } from './ai/prompt';
import { PERSONA_PROMPTS } from './ai/prompts.gen';

export interface Env extends Keys, StatsEnv {
  SHARD: DurableObjectNamespace<Shard>;
  BUDGET: DurableObjectNamespace<Budget>;
  ACCOUNTS: DurableObjectNamespace<Accounts>;
  ASSETS: Fetcher;
  SHARDS?: string;
  VERSION?: string;
  DAILY_USD_CAP?: string;
  AI_PASSCODE?: string;
  AI_TIMEOUT_MS?: string;
  /** 只给本地测试用：电脑 250–400ms 出一张 */
  FAST_BOTS?: string;
}

const CODE_RE = /^[1-9][0-9]{4}$/;
const COOKIE = 'mj_s';
const accounts = (env: Env) => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'));
function tokenOf(req: Request): string {
  const m = /(?:^|;\s*)mj_s=([A-Za-z0-9_-]{20,100})/.exec(req.headers.get('Cookie') ?? '');
  return m ? m[1] : '';
}
const sessionCookie = (token: string, maxAge: number) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const clientIp = (req: Request) => req.headers.get('CF-Connecting-IP') ?? 'local';

/** /api/auth/*：注册、登录、退出、改密码、我的资料、战绩分页 */
async function authApi(req: Request, env: Env, url: URL): Promise<Response> {
  const op = url.pathname.slice('/api/auth/'.length);
  const acc = accounts(env);
  const token = tokenOf(req);
  const json = (body: unknown, status = 200, cookie?: string) => {
    const h = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    if (cookie) h.set('Set-Cookie', cookie);
    return new Response(JSON.stringify(body), { status, headers: h });
  };
  if (req.method === 'GET') {
    if (op === 'me') return json({ user: token ? await acc.meByToken(token) : null });
    if (op === 'ddz') return json({ stats: token ? await acc.statsByToken(token, 'ddz') : null });
    if (op === 'history') {
      const game = url.searchParams.get('game') === 'ddz' ? 'ddz' : 'mj';
      const h = token ? await acc.historyByToken(token, Number(url.searchParams.get('page') ?? '1'), game) : null;
      return h ? json(h) : json({ err: 'noSession' }, 401);
    }
    return json({ err: 'notFound' }, 404);
  }
  if (req.method !== 'POST') return json({ err: 'method' }, 405);
  const origin = req.headers.get('Origin');
  // 上传头像：本站页面发的 JPEG/WebP 原始字节（前端先缩成 128px）；文件头在账号库里再验一遍
  if (op === 'avatarImg') {
    if (!origin || origin !== url.origin || !/^image\/(jpeg|webp)$/.test(req.headers.get('Content-Type') ?? '')) return json({ err: 'origin' }, 403);
    const len = Number(req.headers.get('Content-Length') ?? '0');
    if (len > AV_MAX_BYTES) return json({ err: 'badAvatar' }, 413);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.length > AV_MAX_BYTES) return json({ err: 'badAvatar' }, 413);
    const r = await acc.uploadAvatarByToken(token, buf);
    return r.ok ? json({ user: r.user }) : json({ err: r.err, retryAfter: r.retryAfter }, r.err === 'avatarLimit' ? 429 : r.err === 'noSession' ? 401 : 400);
  }
  // 只收本站页面发的 JSON（跨站表单带不了 Origin 也设不了 Content-Type）
  if (!origin || origin !== url.origin || !(req.headers.get('Content-Type') ?? '').includes('application/json')) return json({ err: 'origin' }, 403);
  const text = await req.text();
  if (text.length > 1000) return json({ err: 'tooBig' }, 413);
  let b: Record<string, unknown> = {};
  try { b = JSON.parse(text || '{}'); } catch { return json({ err: 'badJson' }, 400); }
  const ip = clientIp(req);
  const done = (r: AuthResult) => (r.ok
    ? json({ user: r.user }, 200, sessionCookie(r.token, SESSION_DAYS * 86400))
    : json({ err: r.err, retryAfter: r.retryAfter }, r.err === 'locked' || r.err === 'regLimit' ? 429 : r.err === 'noSession' ? 401 : 400));
  switch (op) {
    case 'register': return done(await acc.register(b.name, b.password, ip));
    case 'login': return done(await acc.login(b.name, b.password, ip));
    case 'password': return done(await acc.changePassword(token, b.old, b.password, ip));
    case 'logout': await acc.logout(token); return json({ ok: true }, 200, sessionCookie('', 0));
    case 'rename': {
      // 登录用户在「我的战绩」改账号名（会话不变，不用重发 cookie）
      const r = await acc.renameByToken(token, b.name, ip);
      return r.ok ? json({ user: r.user }) : json({ err: r.err, retryAfter: r.retryAfter }, r.err === 'renameLimit' ? 429 : r.err === 'noSession' ? 401 : 400);
    }
    case 'avatar': {
      const r = await acc.setAvatarByToken(token, b.av);
      return r.ok ? json({ user: r.user }) : json({ err: r.err }, r.err === 'noSession' ? 401 : 400);
    }
    case 'guestname': {
      // 游客在首页改名：只校验（和房间里改名同一套规则），不存东西；名字存在浏览器里
      const raw = typeof b.name === 'string' ? b.name : '';
      if (Array.from(raw.normalize('NFKC').trim()).length > MAX_NAME) return json({ err: 'nameLen' }, 400);
      const n = cleanName(raw);
      return n ? json({ name: n }) : json({ err: raw.trim() ? 'nameReserved' : 'emptyName' }, 400);
    }
  }
  return json({ err: 'notFound' }, 404);
}
const PID_RE = /^[A-Za-z0-9_-]{16,40}$/;
const shardCount = (env: Env) => Math.max(1, Math.min(64, Number(env.SHARDS ?? '1') || 1));
const shardOfCode = (code: string, n: number) => Number(code) % n;

/** 线上资源随 Worker 部署，构建号可缓存。本地预览允许只重建前端。 */
let assetBuildCache: string | null = null;
async function assetBuild(env: Env, url: URL): Promise<string | null> {
  // Wrangler 本机 HTTP 预览会把 hostname 改写为配置里的域名。
  const local = env.VERSION === 'dev' && (url.protocol === 'http:' || ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
  if (!local && assetBuildCache) return assetBuildCache;
  try {
    const r = await env.ASSETS.fetch(new Request(url.origin + '/version.json'));
    const b = r.ok ? ((await r.json()) as { build?: unknown }).build : null;
    if (typeof b === 'string' && b) {
      if (!local) assetBuildCache = b;
      return b;
    }
  } catch { /* 读不到就不给，前端只比 VERSION */ }
  return null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      // 别的站（含同站别的子域）的页面发起的握手拒绝：浏览器会带上本站 cookie，能冒用别人的账号入座（dir2b F7）。
      // 没有 Origin 的（压测脚本等非浏览器客户端）带不了别人的 cookie，放行
      const origin = req.headers.get('Origin');
      if (origin && origin !== url.origin) return new Response('bad origin', { status: 403 });
      const room = url.searchParams.get('room') ?? '';
      const n = shardCount(env);
      let shard: number;
      if (room === 'new') shard = Math.floor(cryptoRandom() * n);
      else if (CODE_RE.test(room)) shard = shardOfCode(room, n);
      else return new Response('bad room', { status: 400 });
      const stub = env.SHARD.get(env.SHARD.idFromName('shard-' + shard));
      const fwd = new URL(req.url);
      // 账号只认 cookie 查出来的；客户端自己带的一律删掉
      fwd.searchParams.delete('acct'); fwd.searchParams.delete('acctName'); fwd.searchParams.delete('acctKey');
      const tk = tokenOf(req);
      const who = tk ? await accounts(env).session(tk) : null;
      if (who) { fwd.searchParams.set('acct', String(who.uid)); fwd.searchParams.set('acctName', who.name); fwd.searchParams.set('acctKey', who.key); }
      fwd.searchParams.set('shard', String(shard));
      fwd.searchParams.set('shards', String(n));
      return stub.fetch(new Request(fwd.toString(), req));
    }
    if (url.pathname.startsWith('/api/auth/')) return authApi(req, env, url);
    // 隐藏的访问统计（src/server/stats.ts）：页面每 5 分钟发一拍；/admin/stats 只有管理口令能看
    if (url.pathname === '/api/theme-wish') return themeWishApi(req, env, url);
    if (url.pathname === '/api/visit') return visitApi(req, env, url, async () => { const tk = tokenOf(req); const w = tk ? await accounts(env).session(tk) : null; return w ? { uid: w.uid, name: w.name } : null; });
    if (url.pathname.startsWith('/admin/')) return adminApi(req, env, url);
    // 上传的头像图：地址带版本号（?v=），换图就是新地址，所以可以长缓存
    const avm = /^\/api\/av\/([1-9]\d{0,8})$/.exec(url.pathname);
    if (avm && req.method === 'GET') {
      const r = await accounts(env).avatarImage(Number(avm[1]));
      if (!r) return new Response('not found', { status: 404 });
      const fresh = url.searchParams.get('v') === String(r.v);
      return new Response(r.img, { headers: { 'Content-Type': imageType(r.img) || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': fresh ? 'public, max-age=31536000, immutable' : 'no-store' } });
    }
    if (url.pathname === '/api/health') {
      // build：这次部署的前端资源构建号（public/version.json），主屏幕应用拿它判断要不要刷新（src/client/pwa.ts）
      return Response.json({ ok: true, version: env.VERSION ?? 'dev', build: await assetBuild(env, url), shards: shardCount(env) });
    }
    if (url.pathname === '/api/stats') {
      const n = shardCount(env);
      const all = await Promise.all(Array.from({ length: n }, (_, i) => env.SHARD.get(env.SHARD.idFromName('shard-' + i)).stats()));
      const budget = await env.BUDGET.get(env.BUDGET.idFromName('global')).status();
      return Response.json({
        shards: all, sockets: all.reduce((a, s) => a + s.sockets, 0), rooms: all.reduce((a, s) => a + s.rooms, 0),
        watchers: all.reduce((a, s) => a + s.watchers, 0), aiSpendToday: budget,
      });
    }
    return env.ASSETS.fetch(req);
  },
};

/** 账号库：一个全局 SQLite Durable Object */
export class Accounts extends DurableObject<Env> {
  private store: AccountStore;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new AccountStore(ctx.storage.sql);
  }
  register(name: unknown, pw: unknown, ip: string) { return this.store.register(name, pw, ip); }
  login(name: unknown, pw: unknown, ip: string) { return this.store.login(name, pw, ip); }
  logout(token: string) { return this.store.logout(token); }
  changePassword(token: string, old: unknown, pw: unknown, ip: string) { return this.store.changePassword(token, old, pw, ip); }
  session(token: string) { return this.store.session(token); }
  async meByToken(token: string) { const s = await this.store.session(token); return s ? this.store.me(s.uid) : null; }
  async historyByToken(token: string, page: number, game: 'mj' | 'ddz' = 'mj') { const s = await this.store.session(token); return s ? this.store.history(s.uid, page, game) : null; }
  async statsByToken(token: string, game: 'ddz') { const s = await this.store.session(token); return s ? { name: this.store.me(s.uid)?.name ?? '', ...this.store.gameStats(s.uid, game) } : null; }
  record(recs: PlayRecord[]) { this.store.record(recs); }
  renameByToken(token: string, name: unknown, ip: string) { return this.store.renameByToken(token, name, ip); }
  setAvatarByToken(token: string, av: unknown) { return this.store.setAvatarByToken(token, av); }
  uploadAvatarByToken(token: string, bytes: Uint8Array) { return this.store.uploadAvatarByToken(token, bytes); }
  avatarImage(uid: number) { return this.store.avatarImage(uid); }
  nameOf(uid: number) { return this.store.me(uid)?.name ?? null; }
}

/** 全局每日花费闸（UTC 日）。调用前按最坏花费预留、调用后按实际花费结算，并发也冲不破上限（dir2b F5） */
export class Budget extends DurableObject<Env> {
  private mem = { day: '', usd: -1 };
  private cap() { return Number(this.env.DAILY_USD_CAP ?? '2') || 2; }
  private day() { return new Date().toISOString().slice(0, 10); }
  /** 当天累计（内存里留一份，预留时同步判断加账，不会被并发请求插队） */
  private async cur(): Promise<number> {
    const day = this.day();
    if (this.mem.day !== day || this.mem.usd < 0) {
      const v = (await this.ctx.storage.get<number>('d:' + day)) ?? 0;
      if (this.mem.day !== day || this.mem.usd < 0) this.mem = { day, usd: v };
    }
    return this.mem.usd;
  }
  private async bump(usd: number) {
    await this.cur();
    this.mem.usd = Math.max(0, this.mem.usd + usd);
    await this.ctx.storage.put('d:' + this.mem.day, this.mem.usd);
  }
  async status() {
    const usd = await this.cur();
    return { day: this.mem.day, usd: Math.round(usd * 10000) / 10000, cap: this.cap() };
  }
  async add(usd: number) {
    if (!(usd > 0) || !Number.isFinite(usd)) return;
    await this.bump(usd);
  }
  /** 预留一次调用的最坏花费：预留后会超上限就拒绝。预留的钱立刻记进当天累计。成功返回预留记在哪天（结算时交回来） */
  async reserve(usd: number): Promise<string | false> {
    if (!(usd >= 0) || !Number.isFinite(usd)) return false;
    await this.cur();
    // await 之后再读内存里的账：await 前拿的快照可能已经被并发的预留/结算改过（dir1 S-01）
    if (this.mem.usd + usd > this.cap()) return false;
    this.mem.usd += usd; // 同步加账，后来的请求马上看得到
    await this.ctx.storage.put('d:' + this.mem.day, this.mem.usd);
    return this.mem.day;
  }
  /** 结算：把预留换成实际花费（实际可能比预留少，也可能是 0）。差额记回预留的那天：
   *  跨了 UTC 零点还记到今天，前一天一直多算、今天又少算（复审小问题） */
  async settle(reserved: number, actual: number, day?: string) {
    const a = Number.isFinite(actual) && actual > 0 ? actual : 0;
    const d = a - (Number.isFinite(reserved) ? reserved : 0);
    if (d === 0) return;
    if (!day || day === this.day()) { await this.bump(d); return; }
    const v = (await this.ctx.storage.get<number>('d:' + day)) ?? 0;
    await this.ctx.storage.put('d:' + day, Math.max(0, v + d));
  }
}

interface Att { room: string; pid: string; watch?: boolean; acct?: Acct | null; /** 坐不下、排队观战的人（有自己的 pid） */ queued?: boolean }

export class Shard extends DurableObject<Env> {
  private rooms = new Map<string, Room | DdzRoom>();
  private syncAt = new WeakMap<WebSocket, number>();
  private loading = new Map<string, Promise<Room | DdzRoom | null>>();
  private rate = new Map<WebSocket, { t: number; n: number }>();
  private budgetCache = { at: 0, over: false };

  private passGate = new PassGate(Date.now, (st) => { this.ctx.storage.put('passgate', st).catch((e) => console.error('passgate', e)); });

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // 口令错误计数跨休眠保留（dir2b F4）
    ctx.blockConcurrencyWhile?.(async () => {
      const st = await ctx.storage.get<PassGate['st']>('passgate');
      if (st) this.passGate.st = st;
    });
    // 客户端心跳自动回，不唤醒、不计费
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async stats() {
    let active = 0;
    for (const r of this.rooms.values()) if (r.d.stage === 'playing') active++;
    const all = this.ctx.getWebSockets();
    // 在线房间 = 内存里的房间 + 还有连接的房间（DO 醒来后连接还在，房间要等下一条消息才载入，dir2 S09）
    const codes = new Set(this.rooms.keys());
    let watchers = 0;
    for (const w of all) {
      const a = w.deserializeAttachment() as Att | null;
      if (!a) continue;
      if (a.watch) watchers++;
      if (a.room) codes.add(a.room);
    }
    return { rooms: codes.size, loaded: this.rooms.size, playing: active, sockets: all.length, watchers };
  }

  private modelEntries(): ModelEntry[] {
    return MODELS.map((m) => ({ id: m.id, label: m.label, paid: m.paid, ready: hasKey(m, this.env) }));
  }

  /** 超了上限就记 30 秒（省得每步都问一遍）；没超不缓存，每次调用都去预留（dir2 S04） */
  private budgetStub() { return this.env.BUDGET.get(this.env.BUDGET.idFromName('global')); }

  private async think(req: ThinkReq): Promise<ThinkRes> {
    const m = resolveModel(req.model);
    if (!m || m.provider === 'rule') return { reply: null, usage: null, error: 'ruleBot' };
    if (!hasKey(m, this.env)) return { reply: null, usage: null, error: 'aiNoKey' };
    if (this.budgetCache.over && Date.now() - this.budgetCache.at < 30000) return { reply: null, usage: null, error: 'aiBudget' };
    const system = systemPrompt(req.tiles, req.wilds) + '\n\n## 你的性格\n' + personaPrompt(req.persona, req.wilds);
    const budget = this.budgetStub();
    const reserved = worstCost(m, system.length + req.user.length);
    const day = await budget.reserve(reserved);
    if (!day) {
      this.budgetCache = { at: Date.now(), over: true };
      return { reply: null, usage: null, error: 'aiBudget' };
    }
    const settle = (actual: number) => {
      const p = budget.settle(reserved, actual, day);
      if (this.ctx.waitUntil) this.ctx.waitUntil(p); else return p;
    };
    const timeout = Number(this.env.AI_TIMEOUT_MS ?? '8000') || 8000;
    const t0 = Date.now();
    try {
      const r = await callModel(m, this.env, system, req.user, timeout);
      await settle(r.cost);
      const reply = parseReply(r.text, req.n);
      return { reply, usage: { model: m.id, inTok: r.inTok, outTok: r.outTok, cost: r.cost, ms: r.ms }, error: reply ? undefined : 'aiInvalid' };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 60);
      console.error('ai', m.id, msg);
      // 失败也要记账（dir2b F6）：拒答带着实际花费；接口直接回错误码（没开始生成）记 0；
      // 超时、断网这类不知道供应商算没算钱的，按预留的最坏花费记
      const known = (e as { cost?: unknown })?.cost;
      // 收到了 HTTP 错误响应（OpenAI 兼容接口报 "http 5xx"，Anthropic SDK 的错误带 status，如 529 过载）：没生成，不计费
      const status = (e as { status?: unknown })?.status;
      const cost = typeof known === 'number' ? known : typeof status === 'number' || /^http \d{3}/.test(msg) ? 0 : reserved;
      await settle(cost);
      return { reply: null, usage: { model: m.id, inTok: 0, outTok: 0, cost, ms: Date.now() - t0 }, error: msg.includes('abort') || msg.includes('timed out') ? 'aiTimeout' : 'aiError' };
    }
  }

  private io(code: string): RoomIO {
    return {
      send: (pid, msg) => {
        for (const ws of this.ctx.getWebSockets(code)) {
          const a = ws.deserializeAttachment() as Att | null;
          if (a?.pid === pid) { try { ws.send(msg); } catch { /* 已断 */ } }
        }
      },
      sendWatcher: (pid, msg) => {
        for (const ws of this.ctx.getWebSockets('w:' + code)) {
          if ((ws.deserializeAttachment() as Att | null)?.pid === pid) { try { ws.send(msg); } catch { /* 已断 */ } }
        }
      },
      sendEach: (byPid) => {
        for (const ws of this.ctx.getWebSockets(code)) {
          const msg = byPid.get((ws.deserializeAttachment() as Att | null)?.pid ?? '');
          if (msg !== undefined) { try { ws.send(msg); } catch { /* 已断 */ } }
        }
      },
      sendWatchers: (msg) => {
        for (const ws of this.ctx.getWebSockets('w:' + code)) { try { ws.send(msg); } catch { /* 已断 */ } }
      },
      watchers: () => this.ctx.getWebSockets('w:' + code).length,
      setTimer: (ms, cb) => setTimeout(() => { try { cb(); } catch (e) { console.error('timer', e); } }, ms),
      clearTimer: (h) => clearTimeout(h as number),
      persist: (d) => { this.ctx.storage.put('r:' + d.code, d).catch((e) => console.error('persist', e)); },
      now: () => Date.now(),
      rnd: cryptoRandom,
      think: (req) => this.think(req),
      checkPasscode: (c) => !!this.env.AI_PASSCODE && timingSafeEqual(c, this.env.AI_PASSCODE),
      passGate: this.passGate,
      models: () => this.modelEntries(),
      record: (recs) => { accounts(this.env).record(recs).catch((e) => console.error('record', e)); },
    };
  }

  private timing(): TimingConfig {
    return this.env.FAST_BOTS === '1' ? { ...DEFAULT_TIMING, botMinMs: 250, botMaxMs: 400, paceMs: { slow: 0, normal: 0, fast: 0 } } : DEFAULT_TIMING;
  }

  private async getRoom(code: string): Promise<Room | DdzRoom | null> {
    const r = this.rooms.get(code);
    if (r) return r;
    let p = this.loading.get(code);
    if (!p) {
      p = (async () => {
        const raw = await this.ctx.storage.get<RoomData | DdzRoomData>('r:' + code);
        if (!raw) return null;
        if ('kind' in raw && raw.kind === 'ddz') return this.loadDdz(code, raw);
        const d = raw as RoomData;
        const resumable = d.stage === 'playing' && d.game && d.game.phase !== 'over' && d.pauseSeq === d.game.seq;
        // 存档里的「在线」可能是旧的（掉线时没存盘）：按现在真连着的 socket 重算，不然结算页会一直等一个早走了的人
        const live = new Set(this.ctx.getWebSockets(code).map((x) => (x.deserializeAttachment() as Att | null)?.pid));
        for (const x of d.seats) if (x && !x.bot) x.online = live.has(x.pid);
        // 排队的人也一样：连接早断了（部署、被回收时没收到 close）就从名单里去掉，免得下局把「鬼」请上座
        if (d.queue) { const lq = new Set(this.ctx.getWebSockets('w:' + code).map((x) => (x.deserializeAttachment() as Att | null)?.pid)); d.queue = d.queue.filter((q) => lq.has(q.pid) || live.has(q.pid)); }
        const room = new Room(this.io(code), d, DEFAULT_RULES, this.timing());
        this.rooms.set(code, room);
        // 暂停点只能用一次：之后再意外丢内存，宁可作废重发也不倒带
        if (resumable || room.d.pauseSeq !== undefined) { room.d.pauseSeq = -1; await this.ctx.storage.put('r:' + code, room.d); }
        room.resume(); // 只跟电脑打、正等你吃碰时会重新存暂停点（观战进出、被拒的消息唤醒也不丢）
        return room;
      })();
      this.loading.set(code, p);
      p.finally(() => this.loading.delete(code));
    }
    return p;
  }

  /** 斗地主房间从存档载入（同麻将：按现在真连着的人重算在线、排队，DDZ.md 5.1） */
  private async loadDdz(code: string, d: DdzRoomData): Promise<DdzRoom> {
    const resumable = d.stage === 'playing' && d.game && d.game.phase !== 'over' && d.pauseSeq === d.game.seq;
    const live = new Set(this.ctx.getWebSockets(code).map((x) => (x.deserializeAttachment() as Att | null)?.pid));
    for (const x of d.seats) if (x && !x.bot) x.online = live.has(x.pid);
    if (d.queue) { const lq = new Set(this.ctx.getWebSockets('w:' + code).map((x) => (x.deserializeAttachment() as Att | null)?.pid)); d.queue = d.queue.filter((q) => lq.has(q.pid) || live.has(q.pid)); }
    const room = new DdzRoom(this.io(code), d, this.timing());
    this.rooms.set(code, room);
    if (resumable || room.d.pauseSeq !== undefined) { room.d.pauseSeq = -1; await this.ctx.storage.put('r:' + code, room.d); }
    room.resume();
    return room;
  }

  private async newCode(shard: number, shards: number): Promise<string> {
    const STALE = 6 * 3600 * 1000;
    for (let i = 0; i < 50; i++) {
      let n = 10000 + Math.floor(cryptoRandom() * 90000);
      n = n - (n % shards) + shard;
      if (n > 99999) n -= shards;
      if (n < 10000) n += shards;
      const code = String(n);
      if (this.rooms.has(code)) continue;
      const d = await this.ctx.storage.get<RoomData>('r:' + code);
      if (d && Date.now() - d.lastActive < STALE) continue;
      return code;
    }
    throw new Error('no free code');
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const watch = url.searchParams.get('watch') === '1';
    const pid = url.searchParams.get('pid') ?? '';
    const name = cleanName(url.searchParams.get('name') ?? '');
    const uid = Number(url.searchParams.get('acct') ?? '0');
    const acct: Acct | null = Number.isInteger(uid) && uid > 0 ? { uid, name: (url.searchParams.get('acctName') ?? '').slice(0, 16), key: (url.searchParams.get('acctKey') ?? '').slice(0, 64) || undefined } : null;
    if (!watch && !PID_RE.test(pid)) return new Response('bad pid', { status: 400 });
    let code = url.searchParams.get('room') ?? '';
    let room: Room | DdzRoom | null;
    if (code === 'new') {
      if (watch) return new Response('bad room', { status: 400 });
      code = await this.newCode(Number(url.searchParams.get('shard') ?? 0), Number(url.searchParams.get('shards') ?? 1));
      const game = url.searchParams.get('game');
      room = game === 'ddz' || game === 'ddz4'
        ? DdzRoom.create(code, this.io(code), this.timing(), game === 'ddz4' && DdzRoom.allowFour ? 'four' : 'classic')
        : Room.create(code, this.io(code), this.timing());
      this.rooms.set(code, room);
    } else {
      room = await this.getRoom(code);
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    if (!room) {
      this.ctx.acceptWebSocket(server, ['x']);
      server.send(JSON.stringify({ t: 'err', code: 'noroom', msg: 'noRoom' }));
      server.close(4004, 'no room');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (watch) {
      this.ctx.acceptWebSocket(server, ['w:' + code]);
      server.serializeAttachment({ room: code, pid: '', watch: true } satisfies Att);
      room.watcherJoined((msg) => { try { server.send(msg); } catch { /* 已断 */ } });
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!room.canSeat(pid)) {
      // 坐不下（局中、或四个真人坐满）：不拒，先观战排队，有位子了服务器通知他用自己的 pid 重连入座（老大 12-12）
      this.ctx.acceptWebSocket(server, ['w:' + code]);
      server.serializeAttachment({ room: code, pid, watch: true, queued: true, acct } satisfies Att);
      room.enqueue(pid, name, acct);
      try { server.send(JSON.stringify({ t: 'queued' })); } catch { /* 已断 */ }
      room.watcherJoined((msg) => { try { server.send(msg); } catch { /* 已断 */ } });
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server, [code]);
    server.serializeAttachment({ room: code, pid, acct } satisfies Att);
    const err = room.connect(pid, name, acct);
    if (err) {
      server.send(JSON.stringify({ t: 'err', code: 'full', msg: err }));
      server.close(4009, 'full');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    const a = ws.deserializeAttachment() as Att | null;
    if (!a || a.watch) return; // 观战不能有任何操作
    if (typeof msg !== 'string' || msg.length > 2048) return;
    // 每个连接每秒最多 20 条
    const now = Date.now();
    const r = this.rate.get(ws) ?? { t: now, n: 0 };
    if (now - r.t > 1000) { r.t = now; r.n = 0; }
    if (++r.n > 20) return;
    this.rate.set(ws, r);
    let m: ClientMsg;
    try { m = JSON.parse(msg); } catch { return; }
    if (!m || typeof m !== 'object' || typeof (m as { t?: unknown }).t !== 'string') return;
    const room = await this.getRoom(a.room);
    if (!room) { ws.close(4004, 'no room'); return; }
    if (room.seatOf(a.pid) < 0) { ws.send(JSON.stringify({ t: 'err', code: 'left', msg: 'left' })); return; }
    // 从休眠醒来后，房间在内存里是新的；确保这个人算在线
    const seat = room.d.seats[room.seatOf(a.pid)]!;
    if (!seat.online) room.connect(a.pid, '', a.acct);
    if ((m as { t: string }).t === 'acctSync') {
      // 在「我的战绩」改了账号名：按库里的名字更新座位；同一账号别的连接的附件也换掉，免得醒来重连时把旧名字写回去
      const uid = a.acct?.uid;
      const now = Date.now();
      if (now - (this.syncAt.get(ws) ?? 0) < 3000) return; // 每条都要问一次全局账号库，限速
      this.syncAt.set(ws, now);
      const name = uid ? await accounts(this.env).nameOf(uid) : null;
      if (!uid || !name) return;
      for (const w of this.ctx.getWebSockets(a.room)) {
        const b = w.deserializeAttachment() as Att | null;
        if (b?.acct?.uid === uid && b.acct.name !== name) w.serializeAttachment({ ...b, acct: { ...b.acct, name } });
      }
      room.setAcctName(uid, name);
      return;
    }
    let err: string | null;
    try { err = room instanceof DdzRoom ? room.handle(a.pid, sanitizeDdz(m)) : room.handle(a.pid, sanitize(m)); } catch (e) { console.error('handle', e); err = 'server'; }
    if (err) ws.send(JSON.stringify({ t: 'err', msg: err }));
  }

  async webSocketClose(ws: WebSocket) {
    // 收到客户端的关闭帧要回送关闭帧。否则浏览器可能一直停在 CLOSING，等不到 onclose 重连。
    try { ws.close(1000); } catch { /* 有的运行时已经自动完成了握手 */ }
    await this.onGone(ws);
  }
  async webSocketError(ws: WebSocket) { await this.onGone(ws); }

  private async onGone(ws: WebSocket) {
    this.rate.delete(ws);
    const a = ws.deserializeAttachment() as Att | null;
    if (!a) return;
    const room = this.rooms.get(a.room) ?? (await this.getRoom(a.room));
    if (!room) return;
    if (a.watch) {
      // 排队观战的人走了：从队里拿掉（同一个 pid 还开着别的观战页就留着）
      if (a.queued && !this.ctx.getWebSockets('w:' + a.room).some((x) => x !== ws && (x.deserializeAttachment() as Att | null)?.pid === a.pid)) room.unqueue(a.pid);
      room.watchersChanged();
    }
    else {
      const still = this.ctx.getWebSockets(a.room).some((x) => x !== ws && (x.deserializeAttachment() as Att | null)?.pid === a.pid);
      if (!still) room.disconnect(a.pid);
    }
    // 房间没人连着了：存档后从内存里放掉
    if (!this.ctx.getWebSockets(a.room).some((x) => x !== ws) && !this.ctx.getWebSockets('w:' + a.room).some((x) => x !== ws)) {
      room.d.pauseSeq = room.d.game ? room.d.game.seq : -1;
      await this.ctx.storage.put('r:' + a.room, room.d);
      this.rooms.delete(a.room);
    }
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

/** 斗地主的入口校验（DDZ.md 5.1）：牌号 0–107、最多 33 张、不重复 */
function sanitizeDdz(m: any): DdzClientMsg {
  const int = (x: unknown, lo: number, hi: number) => (Number.isInteger(x) && (x as number) >= lo && (x as number) < hi ? (x as number) : -1);
  switch (m.t) {
    case 'act': {
      const a = m.a ?? {};
      if (a.type === 'pass') return { t: 'act', a: { type: 'pass' } };
      if (a.type === 'bid') return { t: 'act', a: { type: 'bid', v: int(a.v, 0, 5) } };
      if (a.type === 'play') return { t: 'act', a: { type: 'play', cards: Array.isArray(a.cards) ? a.cards.slice(0, 33).map((c: unknown) => int(c, 0, 108)) : [] } };
      return { t: 'noop' } as any;
    }
    case 'addBot': return { t: 'addBot', seat: m.seat === undefined ? undefined : int(m.seat, 0, 4) };
    case 'removeBot': return { t: 'removeBot', seat: int(m.seat, 0, 4) };
    case 'sit': return { t: 'sit', seat: int(m.seat, 0, 4) };
    case 'mode': return { t: 'mode', v: m.v === 'four' ? 'four' : m.v === 'classic' ? 'classic' : ('' as any) };
    case 'bidMode': return { t: 'bidMode', v: m.v === 'rob' ? 'rob' : m.v === 'score' ? 'score' : ('' as any) };
    case 'pace': return { t: 'pace', v: (typeof m.v === 'string' ? m.v.slice(0, 10) : '') as 'slow' | 'normal' | 'fast' };
    case 'rename': return { t: 'rename', name: typeof m.name === 'string' ? m.name.slice(0, 40) : '' };
    case 'emote': return { t: 'emote', e: int(m.e, 0, 100), to: int(m.to, 0, 4) };
    case 'auto': case 'unauto': case 'start': case 'next': case 'leave': return { t: m.t };
  }
  return { t: 'noop' } as any;
}

/** 入口校验：只放行认识的字段和类型 */
export function sanitize(m: any): ClientMsg {
  const int = (x: unknown, lo: number, hi: number) => (Number.isInteger(x) && (x as number) >= lo && (x as number) < hi ? (x as number) : -1);
  const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
  switch (m.t) {
    case 'act': {
      const a = m.a ?? {};
      switch (a.type) {
        case 'discard': return { t: 'act', a: { type: 'discard', tile: int(a.tile, 0, 136) } };
        case 'gang': return { t: 'act', a: { type: 'gang', kind: int(a.kind, 0, 34) } };
        case 'chi': return { t: 'act', a: { type: 'chi', tiles: Array.isArray(a.tiles) ? a.tiles.slice(0, 2).map((t: unknown) => int(t, 0, 136)) : [] } };
        case 'hu': case 'peng': case 'pass': return { t: 'act', a: { type: a.type } };
      }
      return { t: 'noop' } as any;
    }
    case 'addBot': return { t: 'addBot', seat: m.seat === undefined ? undefined : int(m.seat, 0, 4) };
    case 'removeBot': return { t: 'removeBot', seat: int(m.seat, 0, 4) };
    case 'sit': return { t: 'sit', seat: int(m.seat, 0, 4), version: int(m.version, 0, Number.MAX_SAFE_INTEGER) };
    case 'swapAns': return { t: 'swapAns', ok: m.ok === true, id: m.id === undefined ? undefined : str(m.id, 64) };
    case 'setAI': return { t: 'setAI', seat: int(m.seat, 0, 4), model: str(m.model, 80), persona: str(m.persona, 20) };
    case 'unlock': return { t: 'unlock', code: str(m.code, 64) };
    case 'rename': return { t: 'rename', name: str(m.name, 40) };
    case 'pace': return { t: 'pace', v: str(m.v, 10) as 'slow' | 'normal' | 'fast' };
    case 'tiles': return { t: 'tiles', v: int(m.v, 0, 100) as 13 | 16 };
    case 'wilds': return { t: 'wilds', v: m.v === true };
    case 'five': return typeof m.v === 'boolean' ? { t: 'five', v: m.v } : ({ t: 'noop' } as any); // 开关必须是真布尔：缺字段、字符串、数字不当成「关」
    case 'unauto': return { t: 'unauto' };
    case 'auto': return { t: 'auto' };
    case 'say': return { t: 'say', p: int(m.p, 0, 100) };
    case 'emote': return { t: 'emote', e: int(m.e, 0, 100), to: int(m.to, 0, 4) };
    case 'avatar': return { t: 'avatar', v: str(m.v, 24) };
    case 'next': return { t: 'next', gid: m.gid === undefined ? undefined : str(m.gid, 64), ...(m.skipOffline === true ? { skipOffline: true as const } : {}) }; // skipOffline 只认真布尔 true，其他一律丢掉
    case 'start': case 'leave': return { t: m.t };
  }
  return { t: 'noop' } as any;
}

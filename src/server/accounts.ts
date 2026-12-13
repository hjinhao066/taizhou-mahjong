// 账号：用户名 + 密码（不要邮箱、不做找回）、30 天会话、错密码限速、累计积分和对局历史。
// 和运行环境无关：线上是 SQLite Durable Object 的 ctx.storage.sql，测试用 node:sqlite 套同样的接口。

export interface SqlCursor { toArray(): Record<string, unknown>[] }
export interface Sql { exec(query: string, ...bindings: unknown[]): SqlCursor }

/** Workers 的 WebCrypto 里 PBKDF2 最多 10 万次迭代（再多直接报错），就用这个上限 */
export const PBKDF2_ITER = 100_000;
export const SESSION_DAYS = 30;
export const SESSION_MS = SESSION_DAYS * 24 * 3600 * 1000;
export const MAX_FAILS = 5;
export const LOCK_MS = 10 * 60 * 1000;
/** 同一个 IP 一小时最多注册这么多个号 */
export const REG_PER_HOUR = 10;
/** 账号改名：一天最多几次（名字被占的尝试也算，免得拿改名试名字有没有人用） */
export const RENAME_PER_DAY = 3;
export const PAGE_SIZE = 20;
export const NAME_MIN = 3, NAME_MAX = 16, PW_MIN = 6, PW_MAX = 64;

/** 不让注册的名字：包含这些就拒（不分大小写） */
const RESERVED_PARTS = ['admin', 'administrator', 'root', 'system', 'moderator', 'official', 'support', 'staff', '管理员', '管理', '官方', '客服', '系统', '版主', 'anthropic', 'claude'];
const RESERVED_EXACT = ['mod', 'sys', 'bot', 'ai', 'null', 'undefined', 'guest', 'test', '游客', '电脑', '玩家', 'player', 'host', '房主', 'me', 'you'];

/** 渲染出来是空白的「填充字」（Hangul Filler 一类），名字里不许有，不然能起隐形名字（dir2b F9） */
export const INVISIBLE = /[\u115F\u1160\u3164\uFFA0]/gu;
/** 拉丁、西里尔、希腊字母混在一个名字里（аdmin 第一个字是西里尔 а）：拒绝，防冒充 */
export function mixedScripts(name: string): boolean {
  let n = 0;
  for (const re of [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u]) if (re.test(name)) n++;
  return n > 1;
}
/** 保留名。strict（账号名）：名字里含保留词就拒（原规则）。另外不分账号名、游客名：
 *  去掉 _ - 空格 . 以后整个名字就是保留词（ad_min、o-f-f-i-c-i-a-l），或者含中文保留词（管_理_员），也拒。
 *  不拿去掉分隔符后的英文名做子串匹配：Ahmad_Minh 会拼出 admin（dir2b F9 复核） */
const GUEST_EXACT = ['电脑', '房主', 'bot', 'ai'];
export function reservedName(name: string, strict = true): boolean {
  const raw = name.normalize('NFKC').toLowerCase();
  const key = raw.replace(/[_\-\s.·\u00AD]/g, '');
  // 游客名不查整张精确表（Guest、Test、Me 这类游客随便叫），只拦冒充电脑、房主
  if ((strict ? RESERVED_EXACT : GUEST_EXACT).includes(key) || RESERVED_PARTS.includes(key)) return true;
  if (RESERVED_PARTS.some((p) => /[^\x00-\x7f]/.test(p) && key.includes(p))) return true;
  return strict && RESERVED_PARTS.some((p) => raw.includes(p));
}

export interface PublicUser { name: string; score: number; games: number; wins: number; zimo: number; best: number; /** 最高连庄（RULES.md 5.6） */ bestStreak: number; av: string }
/** 头像（老大 12-13）：p1–p28 是内置头像，u<uid>v<版本> 是自己上传的；空 = 按名字自动配 */
export const AV_PRESETS = 28;
export const AV_RE = /^(?:p([1-9]|1\d|2[0-8])|u([1-9]\d{0,8})v([1-9]\d{0,5}))$/;
export const AV_MAX_BYTES = 40_000;
export const AV_PER_DAY = 5;
/** 上传的图只收 JPEG、WebP（前端先缩成 128px 的 JPEG 再传；iPad Safari 的画布存不了 WebP），看文件头，不信 Content-Type */
export function isWebp(b: Uint8Array): boolean {
  const s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  return b.length >= 16 && s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP';
}
export const isJpeg = (b: Uint8Array) => b.length >= 16 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
export const imageType = (b: Uint8Array) => (isJpeg(b) ? 'image/jpeg' : isWebp(b) ? 'image/webp' : '');
/** 同桌：登录用户带 uid（存库用，读战绩时换成他现在的名字，不发给前端） */
export interface Mate { name: string; bot: boolean; wind: number; uid?: number }
/** 一局里一个登录用户的记录（房间在结算时发过来） */
export interface PlayRecord {
  uid: number; gid: string; at: number; room: string; tiles: 13 | 16; wilds?: boolean;
  /** 哪个游戏：不写是麻将；斗地主（DDZ.md 5.3）借用字段：tiles = 几人桌，wind = 0 地主 1 农民，zimo = 春天/反春，points = 倍数 */
  game?: 'mj' | 'ddz';
  /** 入座时的会话（session() 给的 key）；带了就要求结算时还有效 */
  key?: string;
  /** 这局坐哪家：0 东 1 南 2 西 3 北（东就是庄） */
  wind: number; won: boolean; zimo: boolean; net: number; points: number; mates: Mate[];
  /** 这局我坐庄胡、连到了几庄（不是就 0） */
  streak?: number;
}
export interface HistoryItem { at: number; room: string; tiles: number; wilds: boolean; wind: number; dealer: boolean; won: boolean; zimo: boolean; net: number; points: number; mates: Mate[]; streak: number }

export type AuthErr = 'nameLen' | 'nameChars' | 'nameReserved' | 'nameTaken' | 'pwLen' | 'badLogin' | 'locked' | 'badOld' | 'noSession' | 'regLimit' | 'renameLimit' | 'badAvatar' | 'avatarLimit';
export type AuthResult = { ok: true; user: PublicUser; token: string } | { ok: false; err: AuthErr; retryAfter?: number };

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (u: ArrayBuffer) => Array.from(new Uint8Array(u), (x) => x.toString(16).padStart(2, '0')).join('');

export async function hashPassword(pw: string, salt: Uint8Array<ArrayBuffer>, iter = PBKDF2_ITER): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return b64(new Uint8Array(bits));
}
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
function safeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

/** 用户名：去掉首尾空白、统一成 NFKC；3–16 个字（按字算，中文一个字算一个）；只要字母、数字、汉字、_ 和 - */
/** 规则电脑的名字：账号名、游客名都不许用（冒充电脑） */
export const BOT_NAMES = ['阿福', '阿旺', '小玲', '老林'];
export function checkName(raw: unknown): { name: string; key: string } | { err: AuthErr } {
  if (typeof raw !== 'string') return { err: 'nameLen' };
  const name = raw.normalize('NFKC').trim();
  const n = Array.from(name).length;
  if (n < NAME_MIN || n > NAME_MAX) return { err: 'nameLen' };
  if (!/^[\p{L}\p{N}_-]+$/u.test(name) || new RegExp(INVISIBLE.source, 'u').test(name) || mixedScripts(name)) return { err: 'nameChars' };
  const key = name.toLowerCase();
  if (reservedName(name) || BOT_NAMES.includes(name.replace(/[_\-\s.·]/g, ''))) return { err: 'nameReserved' }; // 「阿福_」也算冒充电脑（和游客名同一条规则）
  return { name, key };
}
const checkPw = (pw: unknown): pw is string => typeof pw === 'string' && pw.length >= PW_MIN && pw.length <= PW_MAX;

export class AccountStore {
  constructor(private sql: Sql, private now: () => number = Date.now) {
    sql.exec(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL, hash TEXT NOT NULL, iter INTEGER NOT NULL, created INTEGER NOT NULL,
      score INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
      zimo INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid INTEGER NOT NULL, expires INTEGER NOT NULL)`);
    sql.exec(`CREATE INDEX IF NOT EXISTS sessions_uid ON sessions (uid)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS fails (k TEXT PRIMARY KEY, n INTEGER NOT NULL, last INTEGER NOT NULL, until INTEGER NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL, gid TEXT NOT NULL, at INTEGER NOT NULL, room TEXT NOT NULL,
      tiles INTEGER NOT NULL, wind INTEGER NOT NULL, won INTEGER NOT NULL, zimo INTEGER NOT NULL, net INTEGER NOT NULL,
      points INTEGER NOT NULL, mates TEXT NOT NULL, UNIQUE (uid, gid))`);
    // 按人查战绩走 UNIQUE (uid, gid) 自带的索引就够；原来多建的 (uid, id) 索引每写一条战绩多算一行写入，去掉（dir4 P1-02）
    sql.exec(`DROP INDEX IF EXISTS history_uid`);
    // 无赖子版（RULES.md 7）加的列：线上旧表补上，已有的记录都是有得局
    try { sql.exec(`ALTER TABLE history ADD COLUMN wilds INTEGER NOT NULL DEFAULT 1`); } catch { /* 已经有这列 */ }
    // 斗地主（DDZ.md 5.3）：战绩分游戏。旧记录都是麻将；麻将的累计还在 users 表，别的游戏的累计在 game_stats
    try { sql.exec(`ALTER TABLE history ADD COLUMN game TEXT NOT NULL DEFAULT 'mj'`); } catch { /* 已经有这列 */ }
    sql.exec(`CREATE TABLE IF NOT EXISTS game_stats (uid INTEGER NOT NULL, game TEXT NOT NULL, score INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, game))`);
    // 连庄（RULES.md 5.6）加的列：旧记录都按 0
    try { sql.exec(`ALTER TABLE history ADD COLUMN streak INTEGER NOT NULL DEFAULT 0`); } catch { /* 已经有这列 */ }
    try { sql.exec(`ALTER TABLE users ADD COLUMN best_streak INTEGER NOT NULL DEFAULT 0`); } catch { /* 已经有这列 */ }
    // 头像（老大 12-13）：选的哪个、上传的图和版本号（版本号进图片地址，换图后浏览器不读旧缓存）
    for (const col of [`av TEXT NOT NULL DEFAULT ''`, `img BLOB`, `imgv INTEGER NOT NULL DEFAULT 0`]) {
      try { sql.exec(`ALTER TABLE users ADD COLUMN ${col}`); } catch { /* 已经有这列 */ }
    }
  }

  private row(q: string, ...b: unknown[]) { return this.sql.exec(q, ...b).toArray()[0] as Record<string, any> | undefined; }
  private pub(u: Record<string, any>): PublicUser {
    return { name: u.name, score: Number(u.score), games: Number(u.games), wins: Number(u.wins), zimo: Number(u.zimo), best: Number(u.best), bestStreak: Number(u.best_streak ?? 0), av: String(u.av ?? '') };
  }

  // ---------- 限速：同一个用户名或同一个 IP 连续错 5 次，锁 10 分钟 ----------
  private lockedFor(k: string): number {
    const r = this.row('SELECT until FROM fails WHERE k = ?', k);
    const left = r ? Number(r.until) - this.now() : 0;
    return left > 0 ? left : 0;
  }
  private fail(k: string, max = MAX_FAILS, windowMs = LOCK_MS, lockMs = LOCK_MS) {
    const now = this.now();
    const r = this.row('SELECT n, last FROM fails WHERE k = ?', k);
    // 上次错是很久以前：重新数
    let n = r && now - Number(r.last) < windowMs ? Number(r.n) + 1 : 1;
    let until = 0;
    if (n >= max) { until = now + lockMs; n = 0; }
    this.sql.exec('INSERT INTO fails (k, n, last, until) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, last = excluded.last, until = excluded.until', k, n, now, until);
  }
  private clearFails(k: string) { this.sql.exec('DELETE FROM fails WHERE k = ?', k); }
  private locked(keys: string[]): number { return Math.max(0, ...keys.map((k) => this.lockedFor(k))); }

  private async newSession(uid: number): Promise<string> {
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    const token = b64url(raw);
    const now = this.now();
    this.sql.exec('DELETE FROM sessions WHERE uid = ? AND expires < ?', uid, now);
    this.sql.exec('INSERT INTO sessions (token, uid, expires) VALUES (?, ?, ?)', await sha256(token), uid, now + SESSION_MS);
    return token;
  }

  async register(nameRaw: unknown, pw: unknown, ip: string): Promise<AuthResult> {
    const c = checkName(nameRaw);
    if ('err' in c) return { ok: false, err: c.err };
    if (!checkPw(pw)) return { ok: false, err: 'pwLen' };
    const rk = 'reg:' + ip;
    const left = this.lockedFor(rk);
    if (left) return { ok: false, err: 'regLimit', retryAfter: Math.ceil(left / 1000) };
    // 名字被占也算一次注册尝试：不然能无限试名字有没有人用（dir2b F12）
    if (this.row('SELECT id FROM users WHERE name_key = ?', c.key)) { this.fail(rk, REG_PER_HOUR, 3600 * 1000, 3600 * 1000); return { ok: false, err: 'nameTaken' }; }
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hash = await hashPassword(pw, salt);
    // 算哈希的时候可能有人抢先注册了同一个名字
    if (this.row('SELECT id FROM users WHERE name_key = ?', c.key)) return { ok: false, err: 'nameTaken' };
    this.sql.exec('INSERT INTO users (name, name_key, salt, hash, iter, created) VALUES (?, ?, ?, ?, ?, ?)', c.name, c.key, b64(salt), hash, PBKDF2_ITER, this.now());
    this.fail(rk, REG_PER_HOUR, 3600 * 1000, 3600 * 1000); // 数注册次数，一小时满 10 个锁这个 IP 一小时（原来只锁 10 分钟，实际一小时能注册约 60 个，dir2b F10）
    const u = this.row('SELECT * FROM users WHERE name_key = ?', c.key)!;
    return { ok: true, user: this.pub(u), token: await this.newSession(Number(u.id)) };
  }

  async login(nameRaw: unknown, pw: unknown, ip: string): Promise<AuthResult> {
    const key = typeof nameRaw === 'string' ? nameRaw.normalize('NFKC').trim().toLowerCase().slice(0, 64) : '';
    const keys = ['u:' + key, 'ip:' + ip];
    const left = this.locked(keys);
    if (left) return { ok: false, err: 'locked', retryAfter: Math.ceil(left / 1000) };
    const u = key ? this.row('SELECT * FROM users WHERE name_key = ?', key) : undefined;
    // 用户名不存在也照样算一遍哈希，免得靠响应快慢试出哪些名字注册过
    const salt = u ? unb64(String(u.salt)) : new Uint8Array(16);
    const h = await hashPassword(typeof pw === 'string' ? pw.slice(0, PW_MAX) : '', salt, u ? Number(u.iter) : PBKDF2_ITER);
    if (!u || !safeEq(h, String(u.hash))) {
      for (const k of keys) this.fail(k);
      const l2 = this.locked(keys);
      return l2 ? { ok: false, err: 'locked', retryAfter: Math.ceil(l2 / 1000) } : { ok: false, err: 'badLogin' };
    }
    this.clearFails('u:' + key);
    return { ok: true, user: this.pub(u), token: await this.newSession(Number(u.id)) };
  }

  /** 会话 → 用户；过期的删掉 */
  async session(token: unknown): Promise<{ uid: number; name: string; key: string } | null> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const th = await sha256(token);
    const r = this.row('SELECT s.uid, s.expires, u.name FROM sessions s JOIN users u ON u.id = s.uid WHERE s.token = ?', th);
    if (!r) return null;
    if (Number(r.expires) < this.now()) { this.sql.exec('DELETE FROM sessions WHERE token = ?', th); return null; }
    return { uid: Number(r.uid), name: String(r.name), key: th };
  }

  async logout(token: unknown) {
    if (typeof token === 'string' && token) this.sql.exec('DELETE FROM sessions WHERE token = ?', await sha256(token));
  }

  /** 改密码：先验旧密码（错了也计入限速）；成功后其他设备的会话全部作废，只留现在这个 */
  async changePassword(token: unknown, oldPw: unknown, newPw: unknown, ip: string): Promise<AuthResult> {
    const s = await this.session(token);
    if (!s) return { ok: false, err: 'noSession' };
    if (!checkPw(newPw)) return { ok: false, err: 'pwLen' };
    const u = this.row('SELECT * FROM users WHERE id = ?', s.uid)!;
    const keys = ['u:' + u.name_key, 'ip:' + ip];
    const left = this.locked(keys);
    if (left) return { ok: false, err: 'locked', retryAfter: Math.ceil(left / 1000) };
    const h = await hashPassword(typeof oldPw === 'string' ? oldPw.slice(0, PW_MAX) : '', unb64(String(u.salt)), Number(u.iter));
    if (!safeEq(h, String(u.hash))) { for (const k of keys) this.fail(k); return { ok: false, err: 'badOld' }; }
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const nh = await hashPassword(newPw, salt);
    this.sql.exec('UPDATE users SET salt = ?, hash = ?, iter = ? WHERE id = ?', b64(salt), nh, PBKDF2_ITER, s.uid);
    this.sql.exec('DELETE FROM sessions WHERE uid = ?', s.uid);
    this.clearFails('u:' + u.name_key);
    return { ok: true, user: this.pub(u), token: await this.newSession(s.uid) };
  }

  /** 改账号名：校验和注册一样、不分大小写唯一；一天最多 RENAME_PER_DAY 次（被占的也算） */
  async renameByToken(token: unknown, nameRaw: unknown, _ip: string): Promise<AuthResult> {
    const s = await this.session(token);
    if (!s) return { ok: false, err: 'noSession' };
    const c = checkName(nameRaw);
    if ('err' in c) return { ok: false, err: c.err };
    const rk = 'rn:' + s.uid;
    const left = this.lockedFor(rk);
    if (left) return { ok: false, err: 'renameLimit', retryAfter: Math.ceil(left / 1000) };
    const DAY = 24 * 3600 * 1000;
    const mine = this.row('SELECT * FROM users WHERE id = ?', s.uid);
    if (mine && mine.name === c.name) return { ok: true, user: this.pub(mine), token: String(token) }; // 没变：不扣今天的次数
    const other = this.row('SELECT id FROM users WHERE name_key = ?', c.key);
    if (other && Number(other.id) !== s.uid) { this.fail(rk, RENAME_PER_DAY, DAY, DAY); return { ok: false, err: 'nameTaken' }; }
    this.sql.exec('UPDATE users SET name = ?, name_key = ? WHERE id = ?', c.name, c.key, s.uid);
    this.fail(rk, RENAME_PER_DAY, DAY, DAY);
    const u = this.row('SELECT * FROM users WHERE id = ?', s.uid)!;
    return { ok: true, user: this.pub(u), token: String(token) };
  }

  /** 选头像：内置的随便换；上传的只能选自己那张、当前版本；空 = 回到自动 */
  async setAvatarByToken(token: unknown, avRaw: unknown): Promise<AuthResult> {
    const s = await this.session(token);
    if (!s) return { ok: false, err: 'noSession' };
    if (typeof avRaw !== 'string') return { ok: false, err: 'badAvatar' };
    const av = avRaw;
    const m = AV_RE.exec(av);
    const u0 = this.row('SELECT imgv FROM users WHERE id = ?', s.uid);
    if (av && (!m || (m[2] && (Number(m[2]) !== s.uid || Number(m[3]) !== Number(u0?.imgv ?? 0))))) return { ok: false, err: 'badAvatar' };
    this.sql.exec('UPDATE users SET av = ? WHERE id = ?', av, s.uid);
    return { ok: true, user: this.pub(this.row('SELECT * FROM users WHERE id = ?', s.uid)!), token: String(token) };
  }

  /** 上传头像：JPEG 或 WebP、不超过 AV_MAX_BYTES；一天最多 AV_PER_DAY 次；传完就换成这张 */
  async uploadAvatarByToken(token: unknown, bytes: Uint8Array): Promise<AuthResult> {
    const s = await this.session(token);
    if (!s) return { ok: false, err: 'noSession' };
    if (bytes.length > AV_MAX_BYTES || !imageType(bytes)) return { ok: false, err: 'badAvatar' };
    const rk = 'av:' + s.uid;
    const left = this.lockedFor(rk);
    if (left) return { ok: false, err: 'avatarLimit', retryAfter: Math.ceil(left / 1000) };
    const DAY = 24 * 3600 * 1000;
    this.fail(rk, AV_PER_DAY, DAY, DAY);
    const v = Number(this.row('SELECT imgv FROM users WHERE id = ?', s.uid)?.imgv ?? 0) + 1;
    this.sql.exec('UPDATE users SET img = ?, imgv = ?, av = ? WHERE id = ?', bytes, v, `u${s.uid}v${v}`, s.uid);
    return { ok: true, user: this.pub(this.row('SELECT * FROM users WHERE id = ?', s.uid)!), token: String(token) };
  }

  /** 上传的头像图（给 /api/av/<uid> 用） */
  avatarImage(uid: number): { img: Uint8Array<ArrayBuffer>; v: number } | null {
    const r = this.row('SELECT img, imgv FROM users WHERE id = ?', uid);
    if (!r?.img) return null;
    return { img: new Uint8Array(r.img as ArrayBuffer) as Uint8Array<ArrayBuffer>, v: Number(r.imgv) };
  }

  me(uid: number): PublicUser | null {
    const u = this.row('SELECT * FROM users WHERE id = ?', uid);
    return u ? this.pub(u) : null;
  }

  /** 别的游戏的累计（麻将用 me()） */
  gameStats(uid: number, game: 'ddz'): { score: number; games: number; wins: number; best: number } {
    const r = this.row('SELECT * FROM game_stats WHERE uid = ? AND game = ?', uid, game);
    return { score: Number(r?.score ?? 0), games: Number(r?.games ?? 0), wins: Number(r?.wins ?? 0), best: Number(r?.best ?? 0) };
  }

  history(uid: number, page: number, game: 'mj' | 'ddz' = 'mj'): { items: HistoryItem[]; total: number; page: number; pages: number } {
    const total = Number(this.row('SELECT COUNT(*) AS n FROM history WHERE uid = ? AND game = ?', uid, game)?.n ?? 0);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    const rows = this.sql.exec('SELECT * FROM history WHERE uid = ? AND game = ? ORDER BY id DESC LIMIT ? OFFSET ?', uid, game, PAGE_SIZE, (p - 1) * PAGE_SIZE).toArray();
    // 同桌里登录用户存的是 uid：换成他现在的名字（改过名就显示新名字）
    const mates = rows.map((r: Record<string, any>) => JSON.parse(String(r.mates)) as Mate[]);
    const uids = [...new Set(mates.flat().map((m) => m.uid).filter((u): u is number => Number.isInteger(u)))];
    const names = new Map<number, string>(uids.length ? this.sql.exec(`SELECT id, name FROM users WHERE id IN (${uids.map(() => '?').join(',')})`, ...uids).toArray().map((r: any) => [Number(r.id), String(r.name)]) : []);
    const show = (m: Mate): Mate => ({ name: (m.uid !== undefined && names.get(m.uid)) || m.name, bot: m.bot, wind: m.wind });
    const items = rows.map((r: Record<string, any>, i: number) => ({
      at: Number(r.at), room: String(r.room), tiles: Number(r.tiles), wilds: r.wilds === undefined || r.wilds === null ? true : !!Number(r.wilds), wind: Number(r.wind), dealer: Number(r.wind) === 0,
      won: !!Number(r.won), zimo: !!Number(r.zimo), net: Number(r.net), points: Number(r.points), mates: mates[i].map(show), streak: Number(r.streak ?? 0),
    }));
    return { items, total, page: p, pages };
  }

  /** 一局结算：每个登录用户写一条历史、更新累计（同一局同一个人只记一次） */
  record(recs: PlayRecord[]) {
    for (const r of recs) {
      if (!this.row('SELECT id FROM users WHERE id = ?', r.uid)) continue;
      // 入座后退出了、或者改了密码（旧会话全删）：这条连接不再代表本人，不记（dir2b F8）
      if (r.key && !this.row('SELECT uid FROM sessions WHERE token = ? AND uid = ? AND expires > ?', r.key, r.uid, this.now())) continue;
      if (this.row('SELECT id FROM history WHERE uid = ? AND gid = ?', r.uid, r.gid)) continue;
      const game = r.game === 'ddz' ? 'ddz' : 'mj';
      const streak = game === 'mj' && typeof r.streak === 'number' && Number.isFinite(r.streak) && r.streak > 0 ? Math.min(999, Math.floor(r.streak)) : 0;
      this.sql.exec('INSERT INTO history (uid, gid, at, room, tiles, wilds, wind, won, zimo, net, points, mates, streak, game) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        r.uid, r.gid, r.at, r.room, r.tiles, r.wilds === false ? 0 : 1, r.wind, r.won ? 1 : 0, r.zimo ? 1 : 0, r.net, r.points, JSON.stringify(r.mates.slice(0, 3)), streak, game);
      if (game !== 'mj') {
        this.sql.exec(`INSERT INTO game_stats (uid, game, score, games, wins, best) VALUES (?, ?, ?, 1, ?, ?)
          ON CONFLICT (uid, game) DO UPDATE SET score = score + excluded.score, games = games + 1, wins = wins + excluded.wins, best = MAX(best, excluded.best)`,
          r.uid, game, r.net, r.won ? 1 : 0, r.won ? r.net : 0);
        continue;
      }
      if (streak) this.sql.exec('UPDATE users SET best_streak = MAX(best_streak, ?) WHERE id = ?', streak, r.uid);
      this.sql.exec('UPDATE users SET score = score + ?, games = games + 1, wins = wins + ?, zimo = zimo + ?, best = MAX(best, ?) WHERE id = ?',
        r.net, r.won ? 1 : 0, r.zimo ? 1 : 0, r.won ? r.points : 0, r.uid);
    }
  }
}

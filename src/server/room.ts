// 房间：座位、电脑玩家（规则机器人或大模型）、计时托管、断线重连、局间准备、累计分、观战、快捷语音表情。
// 和运行环境无关，DO 和测试都用它。
import { DEFAULT_RULES, DEFAULT_TIMING, capOf, divOf, PACES, VARIANTS, rulesFor, type Pace, type RuleConfig, type TimingConfig, type Variant } from '../engine/config';
import { decide, decidePassive } from '../engine/ai';
import { CHAT_COOLDOWN_MS, EMOTES, MEMORY_FIRST, PHRASES, WILD_IDS, isQuick } from '../engine/chat';
import { Banter, LINES, NAG_MAX_MS, NAG_MIN_MS, type Cat, type Utter, wildOpening } from './banter';
import { MEM_DELAY_MS, MEM_HOLD_MS, memorySeed, plan as planMemory, sameTable, snapshot, type Prev } from './hand-memory';
import { GREEN, RED, mulberry32 } from '../engine/tiles';
import { act, canHuWith, isTenpai, legal, newGame, waitingOn, type Action, type Game } from '../engine/game';
import { beginStreak, settleStreak, streakOfSeat, streakRecord, streakView } from '../engine/streak';
import { kindOf, seatWind } from '../engine/tiles';
import { scoreLoser } from '../engine/score';
import { fiveBegin, fiveDone, fiveId, fiveRecord, fiveView, type FiveSeries } from '../engine/five';
import { PERSONAS } from './ai/catalog';
import { choicesFor, describe } from './ai/prompt';
import { AV_RE, BOT_NAMES, INVISIBLE, mixedScripts, reservedName, type PlayRecord } from './accounts';

export interface AIConf { model: string; persona: string }
export interface Seat {
  pid: string; name: string; bot: boolean; online: boolean; score: number;
  /** 连续超时，进入托管 */
  auto: boolean; timeouts: number;
  /** 谁让他托管的（auto 为 true 时才有）：self = 自己点「托管」，电脑照旧替他胡、吃碰杠；
   *  system = 系统替他托管（出牌超时、离桌），电脑只出牌、回应一律过，胡必须本人点（老大 12-14）。
   *  没有（旧存档）按 system 算；掉线没托管的真人同样只出牌不胡 */
  autoBy?: 'self' | 'system';
  ai?: AIConf;
  /** 登录用户的账号 id（游客没有）：用账号名入座，结算时记战绩 */
  uid?: number;
  /** 这个账号这次登录的会话（服务器内部，不发给客户端）：结算时会话已作废（退出、改密码）就不记战绩（dir2b F8） */
  akey?: string;
  /** 自己选的头像（accounts.ts AV_RE）；没有 = 按名字自动配 */
  av?: string;
}
/** 登录账号（worker 从 cookie 查出来交给房间）；null 是游客，undefined 是「不知道、别动」 */
export interface Acct { uid: number; name: string; key?: string }
export interface Usage { model: string; calls: number; inTok: number; outTok: number; cost: number; fallbacks: number; ms: number }
/** act：动作和牌（界面按语言渲染）；why/whyEn：模型给的理由；fallback 时 why 是原因代码 */
export interface AILog { seat: number; act: { type: string; kind: number } | null; why: string; whyEn: string; fallback: boolean }
export interface HandRecord { no: number; winner: number | null; how: string | null; money: number[]; dealer: number; cost?: number; streak?: number; rengDan?: number }
export interface RoomData {
  v: 1;
  code: string;
  seats: (Seat | null)[];
  /** 有人入座、离座或换座时递增，挡住上一个座位布局发来的点击。 */
  seatVersion?: number;
  host: string;
  dealer: number;
  handNo: number;
  stage: 'lobby' | 'playing' | 'result';
  game: Game | null;
  ready: boolean[];
  history: HandRecord[];
  lastActive: number;
  /** 所有人都断开时存的暂停点（= 当时的 game.seq），恢复时相等才接着打 */
  pauseSeq?: number;
  /** 单人局开始干等真人的时刻（掉线、在线不动都算）；满 voidMs 作废这局。存盘，DO 睡过去醒来也接着算 */
  idleFrom?: number;
  /** 结算时因为离线被算作已准备的座位（回来要自己点下一局，dir2 S05）；存盘，DO 休眠醒来也认 */
  offReady?: number[];
  /** 房主输过口令，可以用付费模型 */
  aiUnlocked?: boolean;
  passFails?: number; passLockUntil?: number;
  usage?: (Usage | null)[];
  aiLog?: AILog[];
  /** 电脑出牌速度，默认慢（每家约 5 秒） */
  pace?: Pace;
  /** 座位已定的真人（pid）：自己选成过座（含点自己的座位留下）、或单人房随机过一次；单人房开局不再随机他的座位（老大 12-13，规则会话 12-14） */
  picked?: string[];
  /** 牌数版本：16 张（椒江，默认）/ 13 张（快速）；一局中间不能换 */
  tiles?: Variant;
  /** 有没有得（赖子），默认有；false = 无赖子版（RULES.md 7）。和张数互不影响，一局中间不能换 */
  wilds?: boolean;
  /** 这一局的唯一编号（记战绩去重用） */
  gid?: string;
  /** 局中（或四个真人坐满时）进来的人：先观战排队，有电脑座位或空位时入座（老大 12-12） */
  queue?: QueueEntry[];
  /** 上一局谁坐在哪：结算页有人顶替电脑以后，上一局的名字、输赢还归原来的人（dir3 C02） */
  played?: ({ pid: string; name: string; bot: boolean } | null)[];
  /** 连庄（RULES.md 5.6）：现任庄家连庄数、它属于谁、房间最高连庄；旧存档没有按 0（src/engine/streak.ts） */
  streak?: number; streakPid?: string; bestStreak?: number;
  /** 好友五局小赛（src/engine/five.ts）：five = 本桌开着；fs = 本赛赛分（内部身份，不进 view）。没开的桌两个都没有 */
  five?: boolean; fs?: FiveSeries;
}
export interface QueueEntry { pid: string; name: string; uid?: number; akey?: string }

export interface ThinkReq { model: string; persona: string; user: string; n: number; tiles?: Variant; wilds?: boolean }
export interface ThinkRes { reply: { a: number; why: string; whyEn: string; say: number } | null; usage: Omit<Usage, 'calls' | 'fallbacks'> | null; error?: string }
export interface ModelEntry { id: string; label: string; paid: boolean; ready: boolean }

export interface RoomIO {
  send(pid: string, msg: string): void;
  /** 发给某个排队观战的人（按 pid 找他的观战连接）：通知他入座了 */
  sendWatcher?(pid: string, msg: string): void;
  /** 一次发给好几个人（pid → 消息）：只取一遍连接（dir4 P2-11）；没有就逐个 send */
  sendEach?(byPid: Map<string, string>): void;
  /** 发给所有观战的人 */
  sendWatchers(msg: string): void;
  watchers(): number;
  setTimer(ms: number, cb: () => void): unknown;
  clearTimer(h: unknown): void;
  persist(data: RoomData): void;
  now(): number;
  rnd(): number;
  /** 大模型决策；没有就只用规则机器人 */
  think?(req: ThinkReq): Promise<ThinkRes>;
  checkPasscode?(code: string): boolean;
  /** 全分片共用的口令错误计数（换房间不能接着猜，dir2b F4） */
  passGate?: PassGate;
  models?(): ModelEntry[];
  /** 结算时把登录用户的这局记下来 */
  record?(recs: PlayRecord[]): void;
}

export const MAX_NAME = 16;
export function cleanName(s: unknown): string {
  if (typeof s !== 'string') return '';
  // 统一成 NFKC（全角 ａｄｍｉｎ → admin）；去掉控制字符、方向控制符、零宽字符、软连字符、隐形填充字
  const t = s.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f\u00AD\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(INVISIBLE, '').trim();
  // 游客名也不许叫「官方」「客服」、混用西里尔字母冒充、冒充电脑（阿 福）（dir2b F9）：清成空
  if (mixedScripts(t) || reservedName(t, false) || BOT_NAMES.includes(t.replace(/[_\-\s.·]/g, ''))) return '';
  return Array.from(t).slice(0, MAX_NAME).join('');
}
const AI_CHAT_GAP_MS = 20000;
const PASS_MAX_FAILS = 5, PASS_LOCK_MS = 10 * 60 * 1000;

/** 分片级口令闸：所有房间一小时内一共错 20 次，全分片锁 1 小时（单个房间照旧错 5 次锁 10 分钟） */
export class PassGate {
  static MAX = 20; static WINDOW_MS = 60 * 60 * 1000; static LOCK_MS = 60 * 60 * 1000;
  st = { n: 0, since: 0, until: 0 };
  constructor(private now: () => number = Date.now, private save?: (st: PassGate['st']) => void) {}
  locked(): boolean { return this.st.until > this.now(); }
  fail() {
    const now = this.now();
    if (now - this.st.since > PassGate.WINDOW_MS) this.st = { n: 0, since: now, until: 0 };
    this.st.n++;
    if (this.st.n >= PassGate.MAX) this.st = { n: 0, since: now, until: now + PassGate.LOCK_MS };
    this.save?.(this.st);
  }
}

export type ClientMsg =
  | { t: 'act'; a: Action }
  | { t: 'addBot'; seat?: number }
  | { t: 'removeBot'; seat: number }
  | { t: 'sit'; seat: number; version?: number }
  | { t: 'swapAns'; ok: boolean; id?: string }
  | { t: 'setAI'; seat: number; model: string; persona: string }
  | { t: 'unlock'; code: string }
  | { t: 'start' }
  | { t: 'pace'; v: Pace }
  | { t: 'tiles'; v: Variant }
  | { t: 'wilds'; v: boolean }
  | { t: 'five'; v: boolean }
  | { t: 'unauto' }
  | { t: 'auto' }
  | { t: 'next'; gid?: string; skipOffline?: true }
  | { t: 'leave' }
  | { t: 'rename'; name: string }
  | { t: 'say'; p: number }
  | { t: 'emote'; e: number; to: number }
  | { t: 'avatar'; v: string };

/** 真人换座请求等对方回应多久，过了算拒绝（老大 12-12） */
const SWAP_MS = 30_000;
const SWAP_COOL_MS = 60_000;

export class Room {
  d: RoomData;
  private timer: unknown = null;
  private legacyNextAfter = 0;
  private deadlines: number[] = [0, 0, 0, 0];
  private deadlineKey = '';
  private thinking = new Set<string>();
  private lastChat: number[] = [-1e15, -1e15, -1e15, -1e15];

  constructor(public io: RoomIO, data: RoomData, public rules: RuleConfig = DEFAULT_RULES, public timing: TimingConfig = DEFAULT_TIMING) {
    this.d = data;
    // 说话用自己的随机数（不动发牌和电脑出牌用的那条，测试局面可复现）
    this.banter = new Banter(mulberry32(Array.from(this.d.code ?? '').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)));
    this.d.usage ??= [null, null, null, null];
    this.d.aiLog ??= [];
    // 从存档恢复：存档只在局首局尾，打到一半的局没法接着打，作废重发（全员断开时存的暂停点除外）
    if (this.d.stage === 'playing' && this.d.game && this.d.game.phase !== 'over' && this.d.pauseSeq !== this.d.game.seq) {
      this.d.game = null;
      this.startHand(true);
    }
  }

  static create(code: string, io: RoomIO, timing: TimingConfig = DEFAULT_TIMING): Room {
    return new Room(io, {
      v: 1, code, seats: [null, null, null, null], host: '', dealer: 0, handNo: 0,
      stage: 'lobby', game: null, ready: [false, false, false, false], history: [], lastActive: io.now(),
    }, DEFAULT_RULES, timing);
  }

  seatOf(pid: string): number { return this.d.seats.findIndex((s) => s?.pid === pid); }
  private otherHumansOnline(s: number): boolean { return this.d.seats.some((x, i) => i !== s && x && !x.bot && x.online); }
  humansOnline(): number { return this.d.seats.filter((s) => s && !s.bot && s.online).length; }
  isEmptyOfHumans(): boolean { return !this.d.seats.some((s) => s && !s.bot); }
  private isHost(pid: string) { return this.d.host === pid; }
  /** 换房主一律走这里：房主换了人，口令解锁作废，要新房主重新输（AI.md，dir2b F3） */
  private setHost(pid: string) {
    if (this.d.host !== pid) this.d.aiUnlocked = false;
    this.d.host = pid;
  }

  /** 有人连上来：老位置就重连，新人坐空位或顶掉电脑 */
  connect(pid: string, name: string, acct?: Acct | null): string | null {
    if (acct) name = acct.name;
    let s = this.seatOf(pid);
    let back = false;
    if (s >= 0) {
      const seat = this.d.seats[s]!;
      // 掉线、离桌后回来：系统替他托管的收回，座位还给本人（能胡等他自己点）；自己点的托管不动
      back = !seat.online && seat.auto && seat.autoBy !== 'self';
      if (back) this.manual(seat);
      seat.online = true;
      this.thaw();
      if (this.d.stage === 'result' && this.d.offReady?.includes(s)) { this.d.ready[s] = false; this.d.offReady = this.d.offReady.filter((x) => x !== s); }
      if (acct !== undefined) {
        if (seat.uid !== acct?.uid) {
          this.forgetHand(); // 同一个 pid 换了账号（或登录、退出）：不是原来那个人了
          if (this.d.stage === 'result' && this.fiveHold()) this.d.ready[s] = false; // 五局终局：前任点过的准备不能让新人继承，得自己点
        }
        seat.uid = acct?.uid; seat.akey = acct?.key;
      }
      // 托管不因为重连就取消（开个新标签页不该偷偷收回托管）；要自己打点「我自己打」
      if (name) seat.name = name;
      // 掉线时倒计时被缩成 1.5 秒；连回来了，把原来剩的时间还给你（不是重新给满：开新标签页不能续时）
      const g = this.d.game;
      const before = this.beforeHurry[s];
      this.beforeHurry[s] = 0;
      if (g && this.d.stage === 'playing' && waitingOn(g).includes(s) && this.deadlines[s] && before && this.hurryKey[s] === this.deadlineKey) this.deadlines[s] = Math.max(this.deadlines[s], before);
      // 系统托管收回了：按本人重新给期限（托管时只排了 1.5 秒）
      if (back && g && this.d.stage === 'playing' && waitingOn(g).includes(s) && this.deadlines[s]) this.deadlines[s] = Math.max(this.deadlines[s], this.io.now() + this.delayFor(s, g));
    } else {
      s = this.d.seats.findIndex((x) => x === null);
      if (s < 0 && this.d.stage !== 'playing') s = this.d.seats.findIndex((x) => x?.bot);
      if (s < 0) return 'full';
      // 新人累计分从 0 开始，不继承顶掉的电脑的分（老大 12-12）
      this.setSeat(s, { pid, name: name || '玩家' + (s + 1), bot: false, online: true, score: 0, auto: false, timeouts: 0, ...(acct ? { uid: acct.uid, akey: acct.key } : {}) });
      this.lastChat[s] = -1e15; // 座位换了人：不继承上一个人的聊天冷却（dir2 S08）
      this.unqueue(pid);
      if (this.d.stage === 'result') { this.d.ready[s] = false; this.announceJoin(s); }
    }
    const hostSeat = this.d.seats.find((x) => x?.pid === this.d.host && !x.bot);
    // 没房主、房主走了，或者大厅里房主不在线：交给现在连上来的人
    if (!this.d.host || !hostSeat || (this.d.stage === 'lobby' && !hostSeat.online)) this.setHost(pid);
    this.refreshClaimDeadlines();
    this.touch(true);
    return null;
  }

  /** 这个人现在能不能坐下：老位置、空位，或者局外顶掉电脑 */
  canSeat(pid: string): boolean {
    if (this.seatOf(pid) >= 0) return true;
    return this.d.seats.some((x) => x === null) || (this.d.stage !== 'playing' && this.d.seats.some((x) => x?.bot));
  }
  /** 坐不下：先观战排队（不报 full），这局打完或者有位子了自动入座 */
  enqueue(pid: string, name: string, acct?: Acct | null) {
    const q = (this.d.queue ??= []);
    const e: QueueEntry = { pid, name: acct ? acct.name : name, ...(acct ? { uid: acct.uid, akey: acct.key } : {}) };
    const i = q.findIndex((x) => x.pid === pid);
    if (i >= 0) q[i] = e; else if (q.length < 16) q.push(e);
    this.persist();
  }
  unqueue(pid: string) {
    if (!this.d.queue?.some((x) => x.pid === pid)) return;
    this.d.queue = this.d.queue.filter((x) => x.pid !== pid);
    this.persist();
  }
  /** 排队的人入座：空位优先，局外再顶掉电脑。入座时先算离线（他的观战连接收到通知后用自己的 pid 重连），
   *  结算页上要他自己点下一局（和掉线回来一样，dir2 S05） */
  private seatQueue() {
    const q = this.d.queue;
    while (q?.length) {
      let s = this.d.seats.findIndex((x) => x === null);
      if (s < 0 && this.d.stage !== 'playing') s = this.d.seats.findIndex((x) => x?.bot);
      if (s < 0) return;
      const e = q.shift()!;
      if (this.seatOf(e.pid) >= 0) continue;
      this.setSeat(s, { pid: e.pid, name: e.name || '玩家' + (s + 1), bot: false, online: false, score: 0, auto: false, timeouts: 0, ...(e.uid ? { uid: e.uid, akey: e.akey } : {}) });
      this.lastChat[s] = -1e15;
      if (this.d.stage === 'result') {
        if (this.fiveHold()) this.d.ready[s] = false; // 五局终局：排进来的人也得自己点（不算准备好，顶掉的电脑留下的 ready 也要清）
        else { this.d.ready[s] = true; (this.d.offReady ??= []).push(s); }
      }
      if (!this.d.host) this.setHost(e.pid);
      this.io.sendWatcher?.(e.pid, JSON.stringify({ t: 'seated', seat: s }));
      this.announceJoin(s);
    }
  }
  /** 全桌和观众：「XX 加入了」 */
  private announceJoin(s: number) {
    const msg = JSON.stringify({ t: 'joined', seat: s, name: this.d.seats[s]!.name });
    for (const x of this.d.seats) if (x && !x.bot && x.online && x.pid !== this.d.seats[s]!.pid) this.io.send(x.pid, msg);
    if (this.io.watchers() > 0) this.io.sendWatchers(msg);
  }

  disconnect(pid: string) {
    const s = this.seatOf(pid);
    if (s < 0) return;
    this.d.seats[s]!.online = false;
    if (this.swapReq && (this.swapReq.from === s || this.swapReq.to === s)) this.dropSwap();
    // 大厅里房主关了页面：房主交给下一个在线的真人，别让大家干等着开不了局
    if (this.d.stage === 'lobby' && this.d.host === pid) {
      const next = this.d.seats.find((x) => x && !x.bot && x.online)?.pid;
      if (next) { this.setHost(next); this.persist(); }
    }
    this.hurry(s);
    this.refreshClaimDeadlines();
    // 局外（大厅、结算页）没有定时器，DO 会睡：下线要落盘，不然醒来还当这人在线，「下一局」一直等他
    this.touch(this.d.stage !== 'playing');
  }

  /** 有真人上线/下线：在等的真人要不要限时可能变了（有别的真人在线才限时，只剩自己不限时；出牌和吃碰都一样） */
  private refreshClaimDeadlines() {
    const g = this.d.game;
    if (!g || this.d.stage !== 'playing' || g.phase === 'over') return;
    const now = this.io.now();
    for (const s of waitingOn(g)) {
      const seat = this.d.seats[s];
      if (!seat || seat.bot || !seat.online || seat.auto || !this.deadlines[s]) continue;
      const want = this.delayFor(s, g);
      if (Number.isFinite(want) !== Number.isFinite(this.deadlines[s])) this.deadlines[s] = now + want;
    }
  }

  /** 观战人数变了 */
  watchersChanged() {
    // 只发一条很小的人数消息，半秒内的进出合并成一次；牌局状态不重发（dir4 P1-01：500 人进场原来要发 12.5 万份完整状态）
    if (this.watchTimer !== null) return;
    this.watchTimer = this.io.setTimer(500, () => {
      this.watchTimer = null;
      const msg = JSON.stringify({ t: 'watchers', n: this.io.watchers() });
      for (const seat of this.d.seats) if (seat && !seat.bot && seat.online) this.io.send(seat.pid, msg);
      if (this.io.watchers() > 0) this.io.sendWatchers(msg);
    });
  }
  private watchTimer: unknown = null;
  /** 新观众连上来：只给他一个人发完整状态，其他人只收人数更新 */
  watcherJoined(sendOne: (msg: string) => void) {
    sendOne(JSON.stringify(this.view(-1)));
    this.watchersChanged();
  }

  handle(pid: string, m: ClientMsg): string | null {
    const s = this.seatOf(pid);
    if (s < 0) return 'notInRoom';
    const seat = this.d.seats[s]!;
    switch (m.t) {
      case 'act': {
        const g = this.d.game;
        if (!g || this.d.stage !== 'playing') return 'notStarted';
        const err = act(g, s, m.a);
        if (err) return err;
        this.manual(seat);
        this.d.idleFrom = undefined; // 真人动了就清零（复审 20-2）
        this.afterAction();
        return null;
      }
      case 'addBot': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (this.d.stage === 'playing') return 'notDuringHand';
        const i = m.seat ?? this.d.seats.findIndex((x) => x === null);
        if (!Number.isInteger(i) || i < 0 || i >= 4 || this.d.seats[i]) return 'noSeat';
        this.setSeat(i, this.makeBot(i, 0));
        this.d.ready[i] = true;
        this.touch(true);
        return null;
      }
      case 'sit': {
        // 选座、换座（老大 12-12）：只在局与局之间。空位、电脑直接换；真人要对方同意，30 秒不回算拒绝
        if (this.d.stage === 'playing') return 'notDuringHand';
        if (m.version === -1) return 'swapRefresh';
        if (m.version !== undefined && m.version !== (this.d.seatVersion ?? 0)) return 'swapChanged';
        if (this.swapReq && this.io.now() >= this.swapReq.at + SWAP_MS) this.endSwap('swapTimeout');
        const to = m.seat;
        if (!Number.isInteger(to) || to < 0 || to > 3) return null;
        // 点自己的座位：想留在这儿（单人房就不随机了）。选座只在真选成以后才记（规则会话 12-14）
        if (to === s) { this.markPicked(pid); this.persist(); this.broadcast(); return null; }
        const t = this.d.seats[to];
        if (!t || t.bot) { this.swapSeats(s, to); this.markPicked(pid); this.touch(true); return null; }
        if (!seat.online || !t.online) return 'swapOffline';
        if (this.swapReq) return 'swapBusy';
        for (const [key, until] of this.swapCool) if (until <= this.io.now()) this.swapCool.delete(key);
        if ((this.swapCool.get(pid + '>' + t.pid) ?? 0) > this.io.now()) return 'swapCool';
        const id = crypto.randomUUID();
        this.swapReq = { id, from: s, to, at: this.io.now(), fp: pid, tp: t.pid };
        this.swapTimer = this.io.setTimer(SWAP_MS, () => {
          if (this.swapReq?.id === id) this.endSwap('swapTimeout');
        });
        this.broadcast();
        return null;
      }
      case 'swapAns': {
        const q = this.swapReq;
        if (!q || q.to !== s) return null;
        if (!m.id) return 'swapRefresh';
        if (m.id !== q.id) return 'swapChanged';
        if (this.io.now() >= q.at + SWAP_MS) { this.endSwap('swapTimeout'); return null; }
        const a = this.d.seats[q.from], b = this.d.seats[q.to];
        const ok = m.ok && this.d.stage !== 'playing' && a?.pid === q.fp && b?.pid === q.tp; // 两边还是原来那两个人
        if (ok) { this.swapSeats(q.from, q.to); this.markPicked(q.fp); this.markPicked(q.tp); }
        this.endSwap(ok ? '' : 'swapDeclined');
        if (ok) this.touch(true);
        return null;
      }
      case 'removeBot': {
        if (!this.isHost(pid)) return 'hostOnly';
        // 结算页也能请电脑离座给新人腾位子（老大 12-12）；空着的座位下一局开局时再补电脑
        if (this.d.stage === 'playing') return 'notDuringHand';
        const t = this.d.seats[m.seat];
        if (!t || !t.bot) return 'notBot';
        this.setSeat(m.seat, null);
        this.touch(true);
        return null;
      }
      case 'setAI': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (this.d.stage === 'playing') return 'notDuringHand';
        const t = this.d.seats[m.seat];
        if (!t || !t.bot) return 'notBot';
        const entry = this.modelList().find((x) => x.id === m.model);
        if (!entry) return 'noModel';
        if (entry.paid && !this.d.aiUnlocked) return 'needPass';
        if (!entry.ready) return 'noKey';
        if (!(PERSONAS as readonly string[]).includes(m.persona)) return 'noPersona';
        if (t.ai?.persona !== m.persona || t.ai?.model !== m.model) this.forgetHand(); // 换了电脑的性格：不是上局那个人了（换回来也不算）
        t.ai = { model: m.model, persona: m.persona };
        this.touch(true);
        return null;
      }
      case 'unlock': {
        if (!this.isHost(pid)) return 'hostOnly';
        const now = this.io.now();
        if ((this.d.passLockUntil ?? 0) > now || this.io.passGate?.locked()) return 'passLocked';
        if (!this.io.checkPasscode || !this.io.checkPasscode(String(m.code ?? '').slice(0, 64))) {
          this.io.passGate?.fail();
          this.d.passFails = (this.d.passFails ?? 0) + 1;
          if (this.d.passFails >= PASS_MAX_FAILS) { this.d.passLockUntil = now + PASS_LOCK_MS; this.d.passFails = 0; }
          this.persist();
          return 'badPass';
        }
        this.d.aiUnlocked = true;
        this.d.passFails = 0;
        this.touch(true);
        return null;
      }
      case 'start': {
        if (this.d.stage !== 'lobby') return 'started';
        if (!this.isHost(pid)) return 'hostOnly';
        this.randomSoloSeat();
        // 空位直接补规则电脑（不用一个个加）
        for (let i = 0; i < 4; i++) if (!this.d.seats[i]) { this.setSeat(i, this.makeBot(i, 0)); this.d.ready[i] = true; }
        this.startHand(false);
        return null;
      }
      case 'tiles': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (!VARIANTS.includes(m.v)) return 'unknown';
        if (this.d.stage === 'playing') return 'notDuringHand';
        this.d.tiles = m.v;
        this.touch(true);
        return null;
      }
      case 'wilds': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (typeof m.v !== 'boolean') return 'unknown';
        if (this.d.stage === 'playing') return 'notDuringHand';
        if (m.v) delete this.d.wilds; else this.d.wilds = false;
        this.touch(true);
        return null;
      }
      case 'five': {
        // 五局小赛开关：只有房主、只在大厅、一赛打到一半（含作废回大厅）不能切
        if (!this.isHost(pid)) return 'hostOnly';
        if (typeof m.v !== 'boolean') return 'unknown';
        if (this.d.stage !== 'lobby') return 'notDuringHand';
        if (!!this.d.five === m.v) return null;
        if (this.d.fs?.n) return 'inSeries';
        if (m.v) this.d.five = true; else { delete this.d.five; delete this.d.fs; }
        this.touch(true);
        return null;
      }
      case 'pace': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (!PACES.includes(m.v)) return 'unknown';
        this.d.pace = m.v;
        // 正在等的电脑按新速度重排；真人的倒计时和正在想的大模型不动（不然房主来回切能无限续时）
        const g = this.d.game;
        if (g && this.d.stage === 'playing') {
          const now = this.io.now();
          for (const w of waitingOn(g)) if (this.d.seats[w]?.bot && !this.thinking.has(this.deadlineKey + '#' + w) && this.deadlines[w]) this.deadlines[w] = now + this.delayFor(w, g);
        }
        this.touch(true);
        return null;
      }
      case 'auto': {
        // 自己点「托管」：电脑替你打（单人局不再自动进托管，想挂着就自己点，老大 12-12）
        // 系统托管中再点「托管」：改成自己托管。已能胡时不能用托管反复续时。
        if ((seat.auto && seat.autoBy === 'self') || this.d.stage !== 'playing') return null;
        const g = this.d.game;
        if (g && this.canWinNow(g, s)) return null;
        seat.auto = true; seat.autoBy = 'self';
        if (g && waitingOn(g).includes(s)) this.deadlines[s] = this.io.now() + this.delayFor(s, g);
        this.touch(false);
        return null;
      }
      case 'unauto': {
        // 取消托管：自己接着打；只重算自己的倒计时（不动别人的，也不打断在想的大模型）
        if (!seat.auto) return null;
        this.manual(seat);
        const g = this.d.game;
        if (g && this.d.stage === 'playing' && waitingOn(g).includes(s) && this.deadlines[s]) this.deadlines[s] = this.io.now() + this.delayFor(s, g);
        this.touch(false);
        return null;
      }
      case 'next': {
        if (this.d.stage !== 'result') return null;
        // 「不等离线，重赛」：只有五局终局、有真人没点准备就离线时，这一条 next 才能越过他们；在线真人仍要全部点准备。
        // 自己已经点过准备的也能点（别人断线后他的按钮要回来，不然房间死锁）
        const skip = m.skipOffline === true && this.offlinePending();
        if (this.d.ready[s] && !skip) return null;
        // 只确认本人看到的结算，晚到的消息不能替下一局点准备。
        if (m.gid !== undefined && m.gid !== this.d.gid) return null;
        if (m.gid === undefined && this.io.now() < this.legacyNextAfter) return null;
        // 五局打满的「再赛」只认带本局 gid 的明确点击：不带 gid 的旧消息不能开新赛
        if (m.gid === undefined && this.d.five && fiveDone(this.d.fs)) return null;
        this.d.ready[s] = true;
        this.manual(seat); // 点了下一局说明人回来了
        this.touch(true, skip);
        return null;
      }
      case 'leave': {
        this.forgetHand(); // 明确离桌：就算马上同一个 pid 回来、局中只是挂机，也不再认他是上局那位
        if (this.swapReq && (this.swapReq.from === s || this.swapReq.to === s)) this.dropSwap();
        if (this.d.stage === 'lobby') this.setSeat(s, null);
        else if (this.d.stage === 'result') this.replaceWithBot(s);
        else { seat.online = false; seat.auto = true; seat.autoBy = 'system'; this.hurry(s); }
        if (this.d.host === pid) this.setHost(this.d.seats.find((x) => x && !x.bot && x.online)?.pid ?? '');
        this.touch(true);
        return null;
      }
      case 'rename': {
        if (seat.uid) return 'accountName'; // 登录了就用账号名（在「我的战绩」里改）
        if (typeof m.name === 'string' && Array.from(m.name.normalize('NFKC').trim()).length > MAX_NAME) return 'nameLen';
        const n = cleanName(m.name);
        if (!n) return typeof m.name === 'string' && m.name.trim() ? 'nameReserved' : 'emptyName';
        if (n === seat.name) return 'nameSame'; // 清洗后跟原来一样：明说，前端好关掉改名框（复审 4）
        seat.name = n;
        this.touch(true);
        return null;
      }
      case 'avatar': {
        // 换头像（老大 12-13）：内置的谁都能选；上传的只能是自己账号那张（版本号由账号库管，这里只认 uid）
        const av = typeof m.v === 'string' ? m.v : '';
        const mm = AV_RE.exec(av);
        if (av && (!mm || (mm[2] && Number(mm[2]) !== seat.uid))) return 'badAvatar';
        if ((seat.av ?? '') === av) return null;
        if (av) seat.av = av; else delete seat.av;
        this.touch(true);
        return null;
      }
      case 'say': {
        if (!isQuick(m.p)) return 'noPhrase'; // 菜单里的句子（0–21 和赖子梗 25–27）
        const e1 = this.chat(s, { t: 'chat', seat: s, p: m.p });
        if (!e1) this.banter.spoke(this.io.now());
        return e1;
      }
      case 'emote': {
        if (!Number.isInteger(m.e) || m.e < 0 || m.e >= EMOTES.length) return 'noEmote';
        if (!Number.isInteger(m.to) || m.to < 0 || m.to > 3 || m.to === s || !this.d.seats[m.to]) return 'noTarget';
        const e2 = this.chat(s, { t: 'emote', seat: s, e: m.e, to: m.to });
        if (!e2) this.banter.spoke(this.io.now());
        return e2;
      }
    }
    return 'unknown';
  }

  /** 快捷语音和表情：每人 3 秒一次，发给全桌和观战 */
  private chat(s: number, msg: object, force = false): string | null {
    const now = this.io.now();
    if (!force && now - this.lastChat[s] < CHAT_COOLDOWN_MS) return 'tooFast';
    this.lastChat[s] = now;
    const text = JSON.stringify(msg);
    for (const x of this.d.seats) if (x && !x.bot && x.online) this.io.send(x.pid, text);
    this.io.sendWatchers(text);
    return null;
  }
  // ---------- 电脑主动说话（banter.ts）：按事件起哄、嘲讽、鼓励；每人每局 2–3 句，全桌隔 6–8 秒 ----------
  private banter!: Banter;
  private chatTimer: unknown = null;
  private banterN = -1;
  /** 上一局的公开结果快照（只在内存，不存盘：DO 重启后没有，不会补发）。见 hand-memory.ts */
  private prevHand: Prev | null = null;
  /** 连着几次有话可接却没说（错过就下次必说）。属于现在这位真人，换人就清零 */
  private memQuiet = 0;
  /** 这一局打到一半有人离桌、换座、换账号：这局结束不留记忆（下一局开局时清掉） */
  private memBroken = false;
  /** 桌上的人或电脑变了（离桌、换座、换账号、换电脑和性格）：上局的事不再是这些人的事，当场忘掉，
   *  含还没说出口的那句。短线重连同一个人不算，不走这里 */
  private forgetHand() {
    this.prevHand = null;
    this.memQuiet = 0;
    this.memBroken = true;
    if (this.banter.dropMem()) this.pumpChat(); // 重排队列醒来的时间，不留给空队列的闹钟
  }
  /** 记忆句只在牌局进行、没人在吃碰杠胡回应的当口说（不盖出牌和胡牌的动静）；别的时候留在队里等，局一结束就作废。
   *  不用轮询：每次出牌和回应都会走 afterAction → pumpChat，到点自然放开 */
  private holdMem = (x: Utter) => x.kind === 'say' && !!x.mem && !(this.d.stage === 'playing' && this.d.game?.phase === 'play');
  private nagKey = '';
  private nagAt = Infinity;
  private persona(s: number) { return this.d.seats[s]?.ai?.persona; }
  private bots(): number[] { return [0, 1, 2, 3].filter((i) => this.d.seats[i]?.bot); }
  /** 挑一个还有话要说的电脑（排除 not），按性格话多的优先 */
  private pickBot(not = -1): number {
    const c = this.bots().filter((i) => i !== not && this.banter.left(i) > 0);
    if (!c.length) return -1;
    const w = c.map((i) => this.banter.persona(this.persona(i)).talk);
    let x = this.banter.rnd() * w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < c.length; k++) { x -= w[k]; if (x <= 0) return c[k]; }
    return c[c.length - 1];
  }
  private sayLater(s: number, cat: Cat, base: number, holdMs = 20000) {
    if (s < 0 || !this.banter.roll(s, this.persona(s), base)) return;
    const now = this.io.now();
    this.banter.enqueue({ seat: s, kind: 'say', p: this.banter.pick(s, this.persona(s), cat), opening: cat === 'opening' }, now, now + holdMs);
  }
  private emoteLater(s: number, to: number, base: number) {
    if (s < 0 || !this.banter.roll(s, this.persona(s), base)) return;
    const em = this.banter.persona(this.persona(s)).emotes;
    const now = this.io.now();
    this.banter.enqueue({ seat: s, kind: 'emote', e: em[Math.floor(this.banter.rnd() * em.length)], to }, now, now + 8000);
  }
  /** 看新发生的牌局事件，决定谁要起哄 */
  private banterEvents(g: Game) {
    const human = (i: number) => !!this.d.seats[i] && !this.d.seats[i]!.bot;
    for (const e of g.events) {
      const n = e.n ?? -1;
      if (n <= this.banterN) continue;
      this.banterN = n;
      const s = e.seat;
      if (s < 0) continue;
      if (e.type === 'discard' && this.d.seats[s]?.bot) {
        const mine = g.p[s].discards.length;
        // 前三巡每人至多一次普通开场，给吃碰杠等现场反应留出配额。
        if (mine <= 3) {
          if (!this.banter.said[s]) this.sayLater(s, 'opening', 0.22, 8000);
        }
        // 中后段还没说够的，找机会说一句
        else if (this.banter.said[s] < 2) this.sayLater(s, 'filler', mine >= 6 ? 0.3 : 0.1);
      } else if (human(s) && (e.type === 'peng' || e.type === 'gang' || e.type === 'chi')) {
        const k = e.kind ?? -1;
        if (e.type === 'gang') this.sayLater(this.pickBot(), 'envyKong', 0.9);
        else if (e.type === 'peng' && (k === RED || k === GREEN)) this.sayLater(this.pickBot(), 'envy', 0.9);
        // 真人吃碰后：随机甩个表情
        if (e.type !== 'gang') this.emoteLater(this.pickBot(), s, 0.45);
      } else if (human(s) && (e.type === 'agang' || e.type === 'bgang')) {
        this.sayLater(this.pickBot(), 'envyKong', 0.9);
      } else if (human(s) && e.type === 'flower' && g.p[s].flowers.length >= 2 && this.banter.once('fl' + s)) {
        this.sayLater(this.pickBot(), 'envy', 0.8);
      } else if (this.d.seats[s]?.bot && (e.type === 'peng' || e.type === 'gang')) {
        // 电脑被碰：被碰那家哎哟一句
        const victim = g.p[s].melds.at(-1)?.from ?? -1;
        if (victim >= 0 && this.d.seats[victim]?.bot) this.sayLater(victim, 'envy', 0.3);
      }
    }
  }
  /** 一局打完：起哄、安慰；没说够 2 句的电脑在结算页补上 */
  private banterSettle(g: Game) {
    // 局中没来得及说的台词到此过期，换成对实际结果的反应。
    this.banter.queue = [];
    const r = g.result!;
    const human = (i: number | null) => i !== null && !!this.d.seats[i] && !this.d.seats[i]!.bot;
    const bot = (i: number | null) => i !== null && !!this.d.seats[i]?.bot;
    const hold = 45000;
    if (r.winner === null) this.sayLater(this.pickBot(), 'draw', 0.9, hold);
    else {
      if (bot(r.winner)) this.sayLater(r.winner, 'iWon', 0.8, hold);
      if (human(r.winner) && r.how === 'zimo') this.sayLater(this.pickBot(), 'zimoCheer', 0.9, hold);
      if (r.how === 'discard' && r.from !== null) {
        if (human(r.from)) this.sayLater(this.pickBot(r.winner), 'dealtIn', 0.8, hold);
        else if (bot(r.from)) this.sayLater(r.from, 'iDealt', 0.7, hold);
      }
      // 真人输了大分（至少一个劣子的钱，默认 400 ÷ 10 = 40，方案 B 是 100）：安慰或者嘲讽
      const big = Math.ceil(capOf(this.rules) / divOf(this.rules));
      r.money.forEach((m, i) => { if (human(i) && m <= -big) this.sayLater(this.pickBot(r.winner ?? -1), this.banter.rnd() < 0.6 ? 'console' : 'dealtIn', 0.8, hold); });
    }
    // 没说够 2 句的补上（算上已经排着的）
    const now = this.io.now();
    for (const i of this.bots()) {
      let need = 2 - this.banter.said[i] - this.banter.queue.filter((q) => q.u.seat === i).length;
      while (need-- > 0) {
        const p = this.banter.pick(i, this.persona(i), 'wrapUp');
        const u: Utter = p >= 0 ? { seat: i, kind: 'say', p } : { seat: i, kind: 'emote', e: 0, to: r.winner ?? i };
        this.banter.enqueue(u, now, now + hold, true);
      }
    }
  }
  /** 说队列里到点的那句，然后排下次醒来（队列、催促） */
  private pumpChat() {
    if (this.chatTimer !== null) { this.io.clearTimer(this.chatTimer); this.chatTimer = null; }
    if (this.humansOnline() === 0) { this.nagAt = Infinity; return; }
    const now = this.io.now();
    const g = this.d.game;
    // 真人想太久：催一句（一次等待只催一次）
    if (this.nagAt <= now) {
      this.nagAt = Infinity;
      if (g && this.d.stage === 'playing' && this.nagKey.startsWith(this.deadlineKey + '#')) {
        const b = this.pickBot();
        if (b >= 0) this.banter.enqueue({ seat: b, kind: 'say', p: this.banter.pick(b, this.persona(b), 'hurry') }, now, now + 6000);
      }
    }
    let u = this.banter.next(now, this.holdMem);
    // 排队时那家电脑已经被真人顶掉了：这句作废（不能让真人「说」电脑的话）
    while (u && !this.d.seats[u.seat]?.bot) u = this.banter.next(now, this.holdMem);
    if (u) {
      if (u.kind === 'say') this.chat(u.seat, { t: u.p >= MEMORY_FIRST ? 'memory' : 'chat', seat: u.seat, p: u.p }, true); // 记忆句走专用消息，旧客户端会忽略
      else this.chat(u.seat, { t: 'emote', seat: u.seat, e: u.e, to: u.to }, true);
      this.banter.spoke(now, u);
    }
    const at = Math.min(this.banter.wakeAt(this.holdMem), this.nagAt);
    if (at < Infinity) this.chatTimer = this.io.setTimer(Math.max(50, at - now), () => { this.chatTimer = null; this.pumpChat(); });
  }
  /** 轮到真人（在线、没托管）就记下开始时间，12–14 秒还没动就催 */
  private armNag(g: Game) {
    const now = this.io.now();
    const h = waitingOn(g).find((i) => { const x = this.d.seats[i]; return x && !x.bot && x.online && !x.auto; });
    // 桌上没电脑就没人催：不排催促计时（全真人局每步省一个计时器，dir4 P2-10）
    if (h === undefined || !this.bots().length) { this.nagKey = ''; this.nagAt = Infinity; return; }
    const key = this.deadlineKey + '#' + h;
    if (key === this.nagKey) return;
    this.nagKey = key;
    this.nagAt = now + NAG_MIN_MS + Math.floor(this.banter.rnd() * (NAG_MAX_MS - NAG_MIN_MS));
  }

  private setSeat(s: number, seat: Seat | null) {
    this.d.seats[s] = seat;
    this.d.seatVersion = (this.d.seatVersion ?? 0) + 1;
    this.forgetHand();
  }

  private makeBot(i: number, score: number): Seat {
    const used = new Set(this.d.seats.map((x) => x?.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? '电脑' + (i + 1);
    // 同桌电脑的性格尽量不重复（头像按性格配，重复了看着像同一个人）
    const usedP = new Set(this.d.seats.map((x) => x?.ai?.persona));
    const free = PERSONAS.filter((p) => !usedP.has(p));
    const pool = free.length ? free : PERSONAS;
    const persona = pool[Math.floor(this.io.rnd() * pool.length)];
    return { pid: 'bot-' + i + '-' + Math.floor(this.io.rnd() * 1e9), name, bot: true, online: true, score, auto: false, timeouts: 0, ai: { model: 'rule', persona } };
  }
  private replaceWithBot(s: number) {
    const old = this.d.seats[s]!;
    this.setSeat(s, this.makeBot(s, old.score));
    this.d.ready[s] = true;
  }

  modelList(): ModelEntry[] {
    return this.io.models?.() ?? [{ id: 'rule', label: '规则机器人', paid: false, ready: true }];
  }

  /** 从存档载入以后调一次：重新排定时器（没定时器的等待会重新存暂停点） */
  resume() {
    const g = this.d.game;
    if (g && this.d.stage === 'playing' && g.phase !== 'over' && this.humansOnline() === 0) {
      // 没真人在线（比如只是观战的人把房间叫醒）：重新存暂停点，不然再睡一次这手就作废了
      if (this.d.pauseSeq !== g.seq) { this.d.pauseSeq = g.seq; this.persist(); }
      return;
    }
    this.schedule();
  }

  /** 上局记忆：只有「这一局是紧接着上一局、同一桌同一批人」才可能说一句；每局最多排一句，开局后 10 秒才说 */
  private queueMemory(prev: Prev | null) {
    if (!prev || !sameTable(prev, { seats: this.d.seats, handNo: this.d.handNo - 1, dealer: this.d.dealer })) return;
    const rnd = mulberry32(memorySeed(this.d.code ?? '', this.d.handNo));
    const m = planMemory(prev, (s) => this.banter.left(s), rnd, this.memQuiet);
    if (m === null) return;
    if (m === 'quiet') { this.memQuiet++; return; }
    this.memQuiet = 0;
    const now = this.io.now();
    this.banter.enqueue({ seat: m.seat, kind: 'say', p: m.p, mem: true }, now + MEM_DELAY_MS, now + MEM_HOLD_MS);
  }

  /** 赖子梗（老大 12-14）：开局 2～6 秒后电脑按手里的赖子说一句；每个电脑最多一句、整桌最多两句，无赖子版不说。
   *  已经排了上局记忆句的电脑不再排（enqueue 一人一句） */
  private queueWildOpening() {
    const g = this.d.game!;
    const bots = this.d.seats.map((x) => !!x?.bot);
    const now = this.io.now();
    // 单独的随机数：不吃房间的 io.rnd，别的随机（电脑出牌、闲聊、洗牌）照旧不变
    const rnd = mulberry32((memorySeed(this.d.code ?? '', this.d.handNo) ^ 0x5bd1e995) >>> 0);
    wildOpening(g, bots, rnd).forEach((x, i) => {
      this.banter.enqueue({ seat: x.seat, kind: 'say', p: x.p }, now + 2000 + i * 4000 + Math.floor(rnd() * 1500), now + 20000);
    });
  }

  private startHand(aborted: boolean) {
    // 取出上局快照并立刻清掉：只用这一次（重连、重建、作废重发都不会再用）
    const prev = aborted ? null : this.prevHand;
    this.prevHand = null;
    this.memBroken = false; // 新的一局重新算有没有人中途离桌换人
    this.d.pauseSeq = -1;
    this.d.idleFrom = undefined; // 上一局留下的干等计时不带进新一局（复审 20-1）
    this.dropSwap(); // 换座请求不带进牌局（复审 20-5）
    this.tenpai = [false, false, false, false];
    this.tenpaiKey = '';
    this.tenpaiSeat = ['', '', '', ''];
    beginStreak(this.d);
    if (this.d.five) this.d.fs = fiveBegin(this.d.fs, this.d.seats); // 打满五局的在这里清零开新赛；作废重发不清
    this.d.game = newGame(this.d.dealer, this.io.rnd, rulesFor(this.d.tiles, this.rules, this.d.wilds !== false));
    this.d.gid = `${this.d.code}-${this.io.now()}-${this.d.handNo}`;
    this.d.stage = 'playing';
    if (!aborted) this.d.handNo++;
    this.d.ready = [false, false, false, false];
    this.d.usage = [null, null, null, null];
    this.d.aiLog = [];
    this.deadlineKey = '';
    this.thinking.clear();
    this.banter.newHand(this.d.seats.map((x) => (x?.bot ? x.ai?.persona ?? '' : null)));
    this.banterN = -1; this.nagKey = ''; this.nagAt = Infinity;
    this.queueMemory(prev);
    this.queueWildOpening();
    // 起手满贯也走统一的结算和广播路径。finishHand 已存档，避免重复写入。
    if (this.d.game.phase !== 'over') this.persist();
    this.afterAction();
  }

  private finishHand() {
    const g = this.d.game!;
    const r = g.result!;
    settleStreak(this.d, g);
    // 上局记忆：趁座位还是打牌时的样子（排队入座、换座之前）拍公开结果快照；中途有人离桌换人的这局不记；没说出口的记忆句不许在结算页补发
    this.prevHand = this.memBroken ? null : snapshot(this.d, r);
    this.banter.dropMem();
    this.d.idleFrom = undefined; // 结算页停多久都不算干等（复审 20-1）
    r.money.forEach((m, i) => { this.d.seats[i]!.score += m; });
    const cost = (this.d.usage ?? []).reduce((a, u) => a + (u?.cost ?? 0), 0);
    this.d.history.push({ no: this.d.handNo, winner: r.winner, how: r.how, money: [...r.money], dealer: this.d.dealer, cost, ...streakRecord(r) });
    if (this.d.history.length > 100) this.d.history.shift();
    if (this.d.five && this.d.fs) fiveRecord(this.d.fs, this.d.gid ?? '', { winner: r.winner, dealer: g.dealer, money: r.money }, this.d.seats);
    this.recordAccounts(g);
    this.d.dealer = r.nextDealer;
    this.d.stage = 'result';
    // 五局终局：离线的真人不算准备好，等他回来或在线的人点「不等离线，重赛」；其他局离线的人先算准备好（不挡别人），
    // 但他在下一局开始前回来了，就得自己点（dir2 S05）
    const hold = this.fiveHold();
    this.d.ready = this.d.seats.map((x) => !x || x.bot || (!x.online && !hold));
    this.d.offReady = hold ? [] : this.d.seats.flatMap((x, i) => (x && !x.bot && !x.online ? [i] : []));
    this.d.played = this.d.seats.map((x) => x && { pid: x.pid, name: x.name, bot: x.bot });
    // 局中进来排队观战的人：这局记完战绩再入座，顶掉电脑（战绩只记入座以后的局）
    this.seatQueue();
    this.clearTimer();
    this.thinking.clear();
    this.nagAt = Infinity;
    this.banterEvents(g);
    this.banterSettle(g);
    this.persist();
    this.pumpChat();
  }

  /** 只记有登录用户在座的局；中途走了（托管打完）照样记 */
  private recordAccounts(g: Game) {
    const r = g.result!;
    const recs: PlayRecord[] = [];
    const windOf = (s: number) => (s - g.dealer + 4) % 4;
    this.d.seats.forEach((x, s) => {
      if (!x?.uid || x.bot) return;
      const won = r.winner === s;
      recs.push({
        uid: x.uid, key: x.akey, gid: this.d.gid ?? `${this.d.code}-${this.d.handNo}`, at: this.io.now(), room: this.d.code,
        tiles: g.rules.handSize === 13 ? 13 : 16, wilds: g.rules.wilds !== false, wind: windOf(s), won, zimo: won && r.how === 'zimo',
        net: r.money[s], points: r.players?.[s]?.score.points ?? 0, streak: streakOfSeat(r, s),
        mates: this.d.seats.flatMap((y, t) => (y && t !== s ? [{ name: y.name, bot: y.bot, wind: windOf(t), ...(y.uid && !y.bot ? { uid: y.uid } : {}) }] : [])),
      });
    });
    if (recs.length) this.io.record?.(recs);
  }

  /** 五局打满、停在终局结算：离线的真人不自动算准备好 */
  private fiveHold(): boolean { return !!this.d.five && fiveDone(this.d.fs); }
  /** 终局结算页上有真人没点准备就离线了：在线的人可以点「不等离线，重赛」（next 带 skipOffline） */
  private offlinePending(): boolean {
    return this.d.stage === 'result' && this.fiveHold() && this.d.seats.some((x, i) => !!x && !x.bot && !x.online && !this.d.ready[i]);
  }

  private maybeNextHand(skipOffline = false): boolean {
    if (this.d.stage !== 'result') return false;
    const hold = this.fiveHold() && !skipOffline;
    const allReady = this.d.seats.every((x, i) => !x || this.d.ready[i] || x.bot || (!x.online && !hold));
    if (!(allReady && this.humansOnline() > 0)) return false;
    // 结算页请走的电脑没人补上：开局时补回电脑
    for (let i = 0; i < 4; i++) if (!this.d.seats[i]) { this.setSeat(i, this.makeBot(i, 0)); this.d.ready[i] = true; }
    this.startHand(false);
    // 续局起手满贯时，任一旧页面都可能还有上局的连击在路上。
    // 仅兼容不带 gid 的旧消息，带 gid 的新页面始终精确匹配牌局。
    this.legacyNextAfter = this.d.stage === 'result' ? this.io.now() + 600 : 0;
    return true;
  }

  private afterAction() {
    const g = this.d.game;
    if (g && g.phase === 'over' && this.d.stage === 'playing') this.finishHand();
    this.schedule();
    if (g && this.d.stage === 'playing') { this.banterEvents(g); this.armNag(g); this.pumpChat(); }
    this.broadcast();
  }

  private canWinNow(g: Game, s: number): boolean {
    if (!waitingOn(g).includes(s)) return false;
    const L = legal(g, s);
    return !!(L.hu || L.claim?.hu);
  }

  /** 给在等的人定时：电脑思考、掉线托管、真人超时托管 */
  private schedule() {
    this.clearTimer();
    const g = this.d.game;
    if (!g || this.d.stage !== 'playing' || g.phase === 'over') return;
    // 干等满时限（单人局在线不动、全员掉线都算，掉线期间 DO 睡过去醒来才发现也算）：作废这局
    if (this.idleTooLong()) { this.voidHand(); return; }
    if (this.humansOnline() === 0) {
      // 没有真人在线就停，不白烧时长；存个暂停点（观战的人还连着时 DO 也可能睡过去）
      // 干等太久的直接作废（醒来时才发现也算）；不设闹钟，让 DO 睡（老大 12-12）
      this.markIdle();
      // 电脑闲聊的定时器也停掉，不让 DO 一直醒着
      if (this.chatTimer !== null) { this.io.clearTimer(this.chatTimer); this.chatTimer = null; }
      if (this.d.pauseSeq !== g.seq) { this.d.pauseSeq = g.seq; this.persist(); }
      if (!this.pausedAt) this.pausedAt = this.io.now(); // 暂停期间倒计时冻结（dir2 S02）
      return;
    }
    this.thaw();
    const now = this.io.now();
    // 同一轮吃碰杠回应里，别人先回应不重置你的倒计时
    const key = g.phase === 'play' ? 'p' + g.seq : g.phase + ':' + (g.discard?.tile ?? g.rob?.tile ?? -1);
    if (this.deadlineKey !== key) {
      this.deadlines = [0, 0, 0, 0];
      for (const s of waitingOn(g)) {
        this.deadlines[s] = now + this.delayFor(s, g);
        // 掉线期间才轮到他：先记下真人本该有的期限，连回来就还给他（不然重连也只剩 1.5 秒，dir2 S01）
        const seat = this.d.seats[s];
        if (seat && !seat.bot && !seat.online && !seat.auto) { this.beforeHurry[s] = now + this.humanDelay(s, g); this.hurryKey[s] = key; }
      }
      this.deadlineKey = key;
    }
    let due = Infinity;
    for (const s of waitingOn(g)) {
      // 在线主动托管遇到自摸、接炮或抢杠，先归还操作，再广播正常的胡/过按钮。
      const seat = this.d.seats[s]!;
      if (!seat.bot && seat.online && seat.auto && seat.autoBy === 'self' && this.canWinNow(g, s)) {
        this.manual(seat);
        this.deadlines[s] = now + this.humanDelay(s, g);
      }
      due = Math.min(due, this.deadlines[s] || now);
    }
    if (due === Infinity) {
      // 没有定时器（只剩一个真人在线、在等他出牌或决定吃碰）：Durable Object 可能睡过去、内存清空，
      // 先存一个暂停点，醒来接着这一手打，不作废重发
      this.markIdle();
      if (this.d.pauseSeq !== g.seq) { this.d.pauseSeq = g.seq; this.persist(); }
      // 只等这个人：满 voidMs 作废这局（老大 12-12）
      this.timer = this.io.setTimer(Math.max(0, this.d.idleFrom! + this.timing.voidMs - now), () => { this.timer = null; if (this.idleTooLong()) this.voidHand(); else this.schedule(); });
      return;
    }
    if (this.d.idleFrom !== undefined) this.d.idleFrom = undefined; // 牌局在往下走：干等计时清零（随下一次存盘落盘）
    // 又有定时器在走了：旧暂停点作废（不然重启会倒回到那一步）
    if ((this.d.pauseSeq ?? -1) >= 0) { this.d.pauseSeq = -1; this.persist(); }
    this.timer = this.io.setTimer(Math.max(0, due - now), () => this.onTimer());
  }

  /** 开始干等（只等那个真人，或者全员掉线）：记下时刻并存盘 */
  private markIdle() {
    if (this.d.idleFrom === undefined) { this.d.idleFrom = this.io.now(); this.persist(); }
  }
  private idleTooLong(): boolean {
    return this.d.idleFrom !== undefined && this.io.now() - this.d.idleFrom >= this.timing.voidMs;
  }
  /** 等太久作废这局：不算分、不记战绩、回大厅；定时器、在想的大模型全停（老大 12-12） */
  private voidHand() {
    this.clearTimer();
    if (this.d.handNo > 0) this.d.handNo--; // 作废的一局不算局数（不入记录）
    this.d.usage = [null, null, null, null];
    this.d.aiLog = [];
    this.thinking.clear();
    this.deadlines = [0, 0, 0, 0];
    this.deadlineKey = '';
    this.pausedAt = 0;
    const d = this.d;
    d.game = null;
    d.stage = 'lobby';
    d.idleFrom = undefined;
    d.pauseSeq = -1;
    if (this.chatTimer !== null) { this.io.clearTimer(this.chatTimer); this.chatTimer = null; }
    this.banter.queue.length = 0;
    this.forgetHand(); // 作废的一局不留记忆
    d.ready = [false, false, false, false];
    d.played = undefined;
    for (const x of d.seats) if (x) this.manual(x);
    const msg = JSON.stringify({ t: 'notice', key: 'handVoid' });
    for (const x of d.seats) if (x && !x.bot && x.online) this.io.send(x.pid, msg);
    this.touch(true);
  }

  /** 本人收回座位：不托管、超时清零 */
  private manual(x: Seat) { x.auto = false; x.timeouts = 0; delete x.autoBy; }
  /** 这家真人现在是不是被动托管（系统替他托管、或掉线没托管）：电脑只出牌、回应一律过；自己点的托管不算（老大 12-14） */
  private passive(s: number): boolean {
    const x = this.d.seats[s];
    return !!x && !x.bot && !(x.auto && x.autoBy === 'self');
  }

  private usesModel(s: number): boolean {
    const seat = this.d.seats[s];
    return !!(seat?.bot && seat.ai && seat.ai.model !== 'rule' && this.io.think);
  }

  private delayFor(s: number, g: Game): number {
    const seat = this.d.seats[s]!;
    const T = this.timing;
    // 电脑轮到出牌时按房间速度多等一会儿；吃碰杠的回应不拖
    const pace = g.phase === 'play' ? T.paceMs[this.d.pace ?? 'slow'] ?? 0 : 0;
    if (seat.bot) return pace + (this.usesModel(s) ? 150 : T.botMinMs + Math.floor(this.io.rnd() * (T.botMaxMs - T.botMinMs)));
    if (!seat.online || seat.auto) return T.offlineMs;
    return this.humanDelay(s, g);
  }
  /** 在线真人自己操作的期限 */
  private humanDelay(s: number, g: Game): number {
    // 只有自己一个真人在线：出牌、吃碰都一直等，不自动托管，电脑也不替你调模型（老大 12-12）；
    // 有别的真人在线：出牌到点托管，吃碰到点默认「过」
    if (!this.otherHumansOnline(s)) return Infinity;
    return g.phase === 'play' ? this.timing.turnMs : this.timing.claimMs;
  }

  private onTimer() {
    this.timer = null;
    const g = this.d.game;
    if (!g || this.d.stage !== 'playing') return;
    const now = this.io.now();
    for (const s of waitingOn(g)) {
      if (!this.deadlines[s] || this.deadlines[s] > now + 5) continue;
      const seat = this.d.seats[s]!;
      const tag = this.deadlineKey + '#' + s;
      if (this.usesModel(s) && !this.thinking.has(tag)) {
        if (this.startThinking(g, s, tag)) return; // 异步，回来再动
      } else if (this.thinking.has(tag)) {
        // 大模型超时兜底：规则机器人接手，迟到的回答作废
        this.thinking.delete(tag);
        this.noteFallback(s, 'aiTimeout');
      } else if (!seat.bot && seat.online && !seat.auto) {
        if (g.phase !== 'play') {
          // 吃碰杠胡超时：默认过，不进托管
          act(g, s, { type: 'pass' });
          break;
        }
        // 出牌超时一次就托管：电脑替你打，别人不用每手干等 35 秒；点「我自己打」随时收回
        seat.timeouts++;
        seat.auto = true; seat.autoBy = 'system';
      }
      // 系统替真人托管（超时、掉线、离桌）只出牌、回应一律过，胡必须本人点；在线主动托管的胡牌决定已在 schedule 交还本人
      const passive = this.passive(s);
      const a = passive ? decidePassive(g, s, this.persona(s)) : decide(g, s, this.persona(s)); // 人设只当偏好：每把自己选求胡或做大（ai.ts）
      // 系统替他过的胡（被动托管、超时）不是他本人选的：不记过胡不胡，回来照常能胡别人打的牌；自己开托管替他过的照旧上锁（老大 12-14）
      if (a?.type === 'pass' && passive && g.claims[s]) (g.sysPass ??= [false, false, false, false])[s] = true;
      if (a) act(g, s, a);
      break; // 一次只动一个人，然后重新排
    }
    this.afterAction();
  }

  /** 交给大模型想；返回 false 表示不用想（能胡直接胡、只有一个选择） */
  private startThinking(g: Game, s: number, tag: string): boolean {
    if (this.passive(s)) return false; // 被动托管的真人不调模型，只出牌（onTimer 里 decidePassive）
    const L = legal(g, s);
    if ((g.phase === 'play' && L.hu) || L.claim?.hu) return false; // 能胡就胡
    const choices = choicesFor(g, s);
    if (choices.length <= 1) return false;
    const seat = this.d.seats[s]!;
    const key = this.deadlineKey;
    this.thinking.add(tag);
    this.deadlines[s] = this.io.now() + this.timing.aiHardMs;
    this.schedule();
    const user = describe(g, s, choices);
    this.io.think!({ model: seat.ai!.model, persona: seat.ai!.persona, user, n: choices.length, tiles: g.rules.handSize === 13 ? 13 : 16, wilds: g.rules.wilds !== false })
      .catch((e) => ({ reply: null, usage: null, error: String(e) }) as ThinkRes)
      .then((res) => {
        if (!this.thinking.has(tag)) return; // 已经兜底过了
        this.thinking.delete(tag);
        if (this.d.game !== g || this.deadlineKey !== key || !waitingOn(g).includes(s)) return;
        if (res.usage) this.addUsage(s, res.usage); // 降级次数由下面的 noteFallback 记，这里不重复记（dir2 S07）
        // 想的时候真人全走了：牌局已暂停，回答不用，有人回来再重新想（dir2 S03）
        // 期限记成暂停那一刻：有人回来时 thaw 往后挪整个暂停时长，正好是回来那一刻；记成回答到达时刻会多等「迟到了多久」（复审小问题）
        if (this.humansOnline() === 0) { this.deadlines[s] = this.pausedAt || this.io.now(); return; }
        let action: Action | null = null;
        if (res.reply) action = choices[res.reply.a].action;
        const shown = action && this.actInfo(g, action);
        if (!action || act(g, s, action)) {
          this.noteFallback(s, res.error ?? 'aiInvalid');
          const a = decide(g, s, this.persona(s)); // 人设只当偏好：每把自己选求胡或做大（ai.ts）
          if (a) act(g, s, a);
        } else {
          this.log(s, shown ?? null, res.reply!.why, res.reply!.whyEn, false);
          const say = res.reply!.say;
          // 模型也不能在开场固定抱怨。前三巡的普通闲聊统一由出牌事件挑选。
          if (g.p[s].discards.length > 3 && say >= 0 && say < PHRASES.length &&
              !WILD_IDS.some(p => p === say) && !LINES.iDealt.some(p => p === say)) {
            const now = this.io.now();
            this.banter.enqueue({ seat: s, kind: 'say', p: say }, now, now + 15000);
          }
        }
        this.afterAction();
      });
    return true;
  }

  private addUsage(s: number, u: NonNullable<ThinkRes['usage']>) {
    const arr = (this.d.usage ??= [null, null, null, null]);
    const cur = (arr[s] ??= { model: u.model, calls: 0, inTok: 0, outTok: 0, cost: 0, fallbacks: 0, ms: 0 });
    cur.calls++; cur.inTok += u.inTok; cur.outTok += u.outTok; cur.cost += u.cost; cur.ms += u.ms;
  }
  private noteFallback(s: number, why: string) {
    const arr = (this.d.usage ??= [null, null, null, null]);
    const cur = (arr[s] ??= { model: this.d.seats[s]?.ai?.model ?? '', calls: 0, inTok: 0, outTok: 0, cost: 0, fallbacks: 0, ms: 0 });
    cur.fallbacks++;
    this.log(s, null, why, '', true);
  }
  /** 记日志前算好动作对应的牌（打出的、碰的、吃的、杠的） */
  private actInfo(g: Game, a: Action): { type: string; kind: number } {
    switch (a.type) {
      case 'discard': return { type: a.type, kind: kindOf(a.tile) };
      case 'gang': return { type: a.type, kind: a.kind };
      case 'peng': case 'chi': return { type: a.type, kind: g.discard ? kindOf(g.discard.tile) : -1 };
      default: return { type: a.type, kind: -1 };
    }
  }
  private log(s: number, act: AILog['act'], why: string, whyEn: string, fallback: boolean) {
    const l = (this.d.aiLog ??= []);
    l.push({ seat: s, act, why, whyEn, fallback });
    if (l.length > 120) l.shift();
  }

  /** 全员离线暂停的时刻；有人回来时把所有期限往后挪暂停了多久（dir2 S02） */
  private pausedAt = 0;
  private thaw() {
    if (!this.pausedAt) return;
    const d = this.io.now() - this.pausedAt;
    this.pausedAt = 0;
    if (d <= 0) return;
    for (let s = 0; s < 4; s++) {
      if (this.deadlines[s] && Number.isFinite(this.deadlines[s])) this.deadlines[s] += d;
      if (this.beforeHurry[s] && Number.isFinite(this.beforeHurry[s])) this.beforeHurry[s] += d;
    }
  }

  /** 掉线或离开：正在等他的话，缩短到托管延迟 */
  private beforeHurry = [0, 0, 0, 0];
  private hurryKey = ['', '', '', ''];
  private hurry(s: number) {
    if (!this.deadlines[s]) return;
    this.beforeHurry[s] = this.deadlines[s];
    this.hurryKey[s] = this.deadlineKey;
    this.deadlines[s] = Math.min(this.deadlines[s], this.io.now() + this.timing.offlineMs);
  }

  /** 换座请求（不存盘：双方都连着 DO 才醒着；睡过去就当作没发过） */
  private swapReq: { id: string; from: number; to: number; at: number; fp: string; tp: string } | null = null;
  private swapTimer: unknown = null;
  /** 静默作废换座请求（开局、有人离座时） */
  private dropSwap() {
    this.swapReq = null;
    if (this.swapTimer !== null) { this.io.clearTimer(this.swapTimer); this.swapTimer = null; }
  }
  /** 被拒或超时后，同一个人 60 秒内不能再问同一个人（防刷屏） */
  private swapCool = new Map<string, number>();
  private endSwap(why: string) {
    const q = this.swapReq;
    if (!q) return;
    this.dropSwap();
    if (why) this.swapCool.set(q.fp + '>' + q.tp, this.io.now() + SWAP_COOL_MS);
    const a = this.d.seats[q.from];
    if (why && a && !a.bot && a.online) this.io.send(a.pid, JSON.stringify({ t: 'notice', key: why }));
    this.broadcast();
  }
  /** 两个座位对调（或者坐到空位上）：人带着累计分走，庄家和风位跟座位走（RULES：庄家是座位，按座位轮庄）。
   *  准备状态、往局记录里的输赢也跟着人走 */
  private markPicked(pid: string) {
    const p = (this.d.picked ??= []);
    if (!p.includes(pid)) p.push(pid);
  }
  /** 单人房第一局开局前，自己的座位还会不会被随机：'open' 会（前端显示「留在这」），'set' 已定（显示「已选定」）；
   *  别的情况（多人房、打过局、观战）不发，前端不显示（规则会话 12-14） */
  private seatPickView(me: number, watcher: boolean): 'open' | 'set' | undefined {
    const d = this.d;
    if (watcher || me < 0 || d.stage !== 'lobby' || d.handNo !== 0 || d.history.length) return undefined;
    const x = d.seats[me];
    if (!x || x.bot || d.seats.filter((y) => y && !y.bot).length !== 1) return undefined;
    return d.picked?.includes(x.pid) ? 'set' : 'open';
  }
  /** 单人房第一局开局前：唯一的真人随机坐到东南西北之一（io.rnd 线上是 crypto 随机数）。
   *  他自己选过座、房间里有 2 个及以上真人、已经打过局的，都不动。庄家仍是东位（d.dealer 不变） */
  private randomSoloSeat() {
    const d = this.d;
    if (d.handNo !== 0 || d.history.length) return;
    const humans = d.seats.map((x, i) => (x && !x.bot ? i : -1)).filter((i) => i >= 0);
    if (humans.length !== 1) return;
    const s = humans[0];
    if (d.picked?.includes(d.seats[s]!.pid)) return;
    const to = Math.min(3, Math.floor(this.io.rnd() * 4));
    if (to !== s) this.swapSeats(s, to);
    // 随机过一次就定下来：第一局作废重开（handNo 退回 0）时不再重新随机（规则会话 12-14）
    this.markPicked(d.seats[to]!.pid);
  }
  private swapSeats(a: number, b: number) {
    const d = this.d;
    [d.seats[a], d.seats[b]] = [d.seats[b], d.seats[a]];
    d.seatVersion = (d.seatVersion ?? 0) + 1;
    this.forgetHand(); // 换座（换回原位也算）：座位和说话的人对不上了
    [d.ready[a], d.ready[b]] = [d.ready[b], d.ready[a]];
    if (d.usage) [d.usage[a], d.usage[b]] = [d.usage[b], d.usage[a]];
    const m = (i: number) => (i === a ? b : i === b ? a : i);
    for (const h of d.history) {
      if (Array.isArray(h.money)) [h.money[a], h.money[b]] = [h.money[b], h.money[a]];
      if (typeof h.winner === 'number' && h.winner >= 0) h.winner = m(h.winner);
      h.dealer = m(h.dealer);
    }
    for (const l of d.aiLog ?? []) l.seat = m(l.seat);
    // 换座请求里的座位号也跟着变（被换走的人发出的请求作废）
    if (this.swapReq && (this.swapReq.from === a || this.swapReq.from === b || this.swapReq.to === a || this.swapReq.to === b)) this.dropSwap();
  }

  private clearTimer() {
    if (this.timer !== null) { this.io.clearTimer(this.timer); this.timer = null; }
  }

  private touch(persist: boolean, skipOffline = false) {
    this.d.lastActive = this.io.now();
    if (this.d.stage !== 'playing') this.seatQueue(); // 局外有人走了、电脑被请走：排队的人入座
    // 这一下凑齐了开新局：开局已经存档、排定时、广播过了，不再多存一遍、多广播一遍（dir4 P1-03）
    if (this.maybeNextHand(skipOffline)) return;
    if (persist) this.persist();
    this.schedule();
    this.broadcast();
  }
  private persist() { this.io.persist(this.d); }

  /** 听牌：手里差一张就能胡（任何一种牌摸到或别人打出都胡）。轮到自己手里多一张时沿用上一次的结果。
   *  按座位、按这家手牌缓存：别人出牌、自己手牌没变就不重算（原来每步四家全算，dir4 P2-06） */
  private tenpai: boolean[] = [false, false, false, false];
  private tenpaiKey = '';
  private tenpaiSeat: string[] = ['', '', '', ''];
  private tenpaiNow(): boolean[] {
    const g = this.d.game;
    if (!g) return [false, false, false, false];
    const key = this.d.handNo + ':' + g.seq;
    if (key === this.tenpaiKey) return this.tenpai;
    for (let s = 0; s < 4; s++) {
      const hand = g.p[s].hand;
      if (hand.length % 3 !== 1) continue;
      const hk = this.d.handNo + ':' + hand.slice().sort((a, b) => a - b).join(',');
      if (hk === this.tenpaiSeat[s]) continue;
      this.tenpai[s] = isTenpai(g, s);
      this.tenpaiSeat[s] = hk;
    }
    this.tenpaiKey = key;
    return this.tenpai;
  }

  /** 明面上的牌点：只算亮出来的碰、明杠、补杠和花；暗杠、手里的暗刻不算（别人看不到） */
  private publicScores() {
    const g = this.d.game;
    if (!g) return [null, null, null, null];
    const R = { ...g.rules, loserCountsConcealed: false };
    return [0, 1, 2, 3].map((s) => {
      const p = g.p[s];
      const melds = p.melds.filter((m) => m.type !== 'agang' && m.type !== 'chi').map((m) => ({ type: m.type, kind: m.kind }));
      if (!melds.length) return null; // 只有花不显示（人人开局都有花，没意思）；有碰杠了再把花一起算上
      return scoreLoser({ seatWind: seatWind(s, g.dealer), melds, flowers: p.flowers.length, handKinds: [] }, R);
    });
  }

  broadcast() {
    // 观众人数、模型目录这一轮只取一次，连接也只枚举一遍（原来每个视图各取一次，dir4 P2-11）
    const ctx = { watchers: this.io.watchers(), models: this.modelList() };
    const out = new Map<string, string>();
    for (let s = 0; s < 4; s++) {
      const seat = this.d.seats[s];
      if (seat && !seat.bot && seat.online) out.set(seat.pid, JSON.stringify(this.view(s, ctx)));
    }
    if (this.io.sendEach) this.io.sendEach(out);
    else for (const [pid, msg] of out) this.io.send(pid, msg);
    if (ctx.watchers > 0) this.io.sendWatchers(JSON.stringify(this.view(-1, ctx)));
  }

  /** 每个人看到的状态：别人的手牌只给张数，暗杠不给牌面；观战（me = -1）谁的手牌都看不到 */
  /** 登录用户在「我的战绩」改了账号名：房间里这个账号的座位跟着换名字（只改显示） */
  setAcctName(uid: number, name: string) {
    let hit = false;
    for (const x of this.d.seats) if (x && !x.bot && x.uid === uid && x.name !== name) { x.name = name; hit = true; }
    for (const q of this.d.queue ?? []) if (q.uid === uid && q.name !== name) { q.name = name; hit = true; }
    if (hit) this.touch(true);
  }

  view(me: number, ctx?: { watchers: number; models: ModelEntry[] }) {
    const d = this.d, g = d.game;
    const watcher = me < 0;
    const models = ctx?.models ?? this.modelList();
    const seats = d.seats.map((x) => x && {
      name: x.name, bot: x.bot, online: x.online, score: x.score, auto: x.auto, av: x.av ?? '',
      ai: x.ai ? { model: x.ai.model, label: models.find((m) => m.id === x.ai!.model)?.label ?? x.ai.model, persona: x.ai.persona } : null,
    });
    const base = {
      t: 'state' as const, code: d.code, me, host: !watcher && d.seats[me]?.pid === d.host, seats,
      stage: d.stage, handNo: d.handNo, gid: d.gid, dealer: d.dealer, ready: d.ready,
      // 房间历史前端不用，不发；模型目录只在准备、结算时发（打牌中不能换电脑，前端记着上一次的）（dir4 P2-05）
      watchers: ctx?.watchers ?? this.io.watchers(),
      aiUnlocked: !watcher && !!d.aiUnlocked, models: watcher || d.stage === 'playing' ? undefined : models, pace: d.pace ?? 'slow', tiles: d.tiles ?? 16, wilds: d.wilds !== false, ...streakView(d, this.rules),
      ...(d.five ? { five: fiveView(d.fs, d.stage === 'result', watcher || !d.seats[me] ? null : fiveId(d.seats[me]!)) } : {}),
      // 结算页显示上一局实际坐着的人（顶替进来的新人不算这局的付款人）
      // 单人局干等：离作废还剩多少（前端剩 1 分钟时提醒一次）
      // 换座请求：发起方、被问的人、还剩多少秒
      seatVersion: d.stage === 'playing' || watcher ? undefined : d.seatVersion ?? 0,
      seatPick: this.seatPickView(me, watcher),
      swapReq: this.swapReq ? { id: this.swapReq.id, from: this.swapReq.from, to: this.swapReq.to, left: Math.max(0, this.swapReq.at + SWAP_MS - this.io.now()) } : null,
      voidLeft: d.stage === 'playing' && d.idleFrom !== undefined ? Math.max(0, d.idleFrom + this.timing.voidMs - this.io.now()) : 0,
      played: d.stage === 'result' && d.played ? d.played.map((x, i) => x && { name: x.name, bot: x.bot, moved: x.pid !== d.seats[i]?.pid, currentSeat: this.seatOf(x.pid) }) : undefined, // moved：这个座位换人了（改名不算，复审 2）
      playedMe: d.stage === 'result' && d.played ? (watcher ? -1 : d.played.findIndex((x) => !!x && x.pid === d.seats[me]?.pid)) : undefined,
      usage: d.usage ?? [], aiLog: d.stage === 'result' && !watcher ? d.aiLog ?? [] : [],
    };
    if (!g) return { ...base, game: null };
    const over = g.phase === 'over';
    const pubDetails = this.publicScores();
    const reveal = (s: number) => (!watcher && (s === me || over));
    const L = watcher ? null : legal(g, me);
    const waiting = waitingOn(g);
    const now = this.io.now();
    let result = g.result;
    if (result && watcher && result.players) {
      result = { ...result, players: result.players.map((p) => ({ ...p, hand: [], groups: undefined })) }; // groups 里是真牌号，也得藏（复审 1）
    }
    return {
      ...base,
      game: {
        seq: g.seq, phase: g.phase, turn: g.turn, dealer: g.dealer,
        wallLeft: Math.max(0, g.wall.length - g.rules.reserveTiles),
        wallTotal: g.wall.length, headTaken: g.headTaken, tailTaken: g.tailTaken, dice: g.dice,
        deKind: g.deKind, deTile: g.deTile, flowerKind: g.flowerKind, whiteAs: g.whiteAs ?? -1, wilds: g.rules.wilds !== false,
        discard: g.discard, rob: g.rob ? { seat: g.rob.seat, tile: g.rob.tile } : null,
        players: g.p.map((p, s) => ({
          handCount: p.hand.length,
          hand: reveal(s) ? p.hand : null,
          melds: p.melds.map((m) => (m.type === 'agang' && !reveal(s) ? { type: m.type, kind: -1, tiles: [-1, -1, -1, -1], from: -1, claimed: -1 } : { type: m.type, kind: m.kind, tiles: m.tiles, from: m.from, claimed: m.claimed })),
          flowers: p.flowers, discards: p.discards,
        })),
        drawn: !watcher && g.turn === me ? g.drawn : -1,
        legal: L ? { discard: L.discard, hu: L.hu, gangs: L.gangs, claim: L.claim, responded: L.responded } : null,
        // 出牌阶段等谁是公开的；吃碰杠胡、抢杠阶段「谁能要这张」是暗牌信息，只告诉本人（dir2b F1）
        waiting: g.phase === 'play' ? waiting : waiting.filter((s) => s === me),
        // 每家真人还剩多少时间（全桌看得见，名牌上显示；电脑、托管、不限时的不发）
        turnLeft: [0, 1, 2, 3].map((i) => { const x = d.seats[i]; const dl = this.deadlines[i]; return x && !x.bot && !x.auto && x.online && waiting.includes(i) && (g.phase === 'play' || i === me) && dl && Number.isFinite(dl) ? Math.max(0, dl - now) : 0; }),
        deadline: !watcher && waiting.includes(me) && this.deadlines[me] && Number.isFinite(this.deadlines[me]) && !d.seats[me]?.auto ? Math.max(0, this.deadlines[me] - now) : 0,
        last: g.events.length ? g.events[g.events.length - 1] : null,
        // 暗杠是哪张牌别人看不到：事件里把牌去掉
        evs: g.events.slice(-6).map((e) => (e.type === 'agang' && (watcher || e.seat !== me) ? { type: e.type, seat: e.seat, n: e.n } : e)),
        tenpai: over ? [false, false, false, false] : this.tenpaiNow(),
        pub: pubDetails.map(sc => sc?.points ?? 0), // 兼容旧客户端
        pubDetails,
        result,
      },
    };
  }
}

export { kindOf };

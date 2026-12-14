// 斗地主房间（DDZ.md 第 5 节）：座位、规则电脑、计时托管、断线重连、局间准备、累计分、观战、表情。
// 和麻将的 Room 一样和运行环境无关（DO 和测试都用它），对 Shard 暴露同样的几个方法。
// 跟麻将比，这一版没有：大模型电脑、快捷语音、电脑起哄、真人之间换座（只能坐空位或顶电脑）。
import { DEFAULT_TIMING, PACES, type Pace, type TimingConfig } from '../engine/config';
import { CHAT_COOLDOWN_MS, EMOTES } from '../engine/chat';
import { act, currentMult, newGame, waitingOn, type DdzAction, type DdzGame } from '../games/ddz/game';
import { decide, hints } from '../games/ddz/bot';
import { FOUR_ENABLED, rulesFor, type BidMode, type DdzMode } from '../games/ddz/rules';
import { BOT_NAMES, type PlayRecord } from './accounts';
import { MAX_NAME, cleanName, type Acct, type ModelEntry, type QueueEntry, type RoomIO, type Seat } from './room';

export interface DdzHand { no: number; landlord: number; landlordWon: boolean; mult: number; money: number[] }
export interface DdzRoomData {
  v: 1;
  kind: 'ddz';
  code: string;
  /** 一直是 4 个位子；经典 3 人只用前 3 个 */
  seats: (Seat | null)[];
  host: string;
  handNo: number;
  stage: 'lobby' | 'playing' | 'result';
  game: DdzGame | null;
  ready: boolean[];
  history: DdzHand[];
  /** 座位已定的真人：自己点「坐这里」选过座、或单人房随机过一次；单人房开局不再随机他的座位（老大 12-13，规则会话 12-14） */
  picked?: string[];
  lastActive: number;
  pauseSeq?: number;
  idleFrom?: number;
  offReady?: number[];
  pace?: Pace;
  mode: DdzMode;
  bidMode: BidMode;
  /** 下一局谁先叫（第一局随机，以后按出牌顺序轮换） */
  first?: number;
  gid?: string;
  queue?: QueueEntry[];
  played?: ({ pid: string; name: string; bot: boolean } | null)[];
}

export type DdzClientMsg =
  | { t: 'act'; a: DdzAction }
  | { t: 'addBot'; seat?: number }
  | { t: 'removeBot'; seat: number }
  | { t: 'sit'; seat: number }
  | { t: 'start' }
  | { t: 'mode'; v: DdzMode }
  | { t: 'bidMode'; v: BidMode }
  | { t: 'pace'; v: Pace }
  | { t: 'auto' }
  | { t: 'unauto' }
  | { t: 'next' }
  | { t: 'leave' }
  | { t: 'rename'; name: string }
  | { t: 'emote'; e: number; to: number };

/** 斗地主出牌、叫地主的时限（有别的真人在线时；只剩自己一个真人不限时） */
const TURN_MS = 25_000;
const BID_MS = 15_000;

export class DdzRoom {
  /** 能不能开四人局（测试里打开）；见 rules.ts FOUR_ENABLED */
  static allowFour = FOUR_ENABLED;
  d: DdzRoomData;
  private timer: unknown = null;
  private deadline = 0;
  private deadlineKey = '';
  private lastChat = [-1e15, -1e15, -1e15, -1e15];
  private pausedAt = 0;
  private beforeHurry = 0;

  constructor(public io: RoomIO, data: DdzRoomData, public timing: TimingConfig = DEFAULT_TIMING) {
    this.d = data;
    // 从存档恢复：打到一半的局只有全员断开时存的暂停点能接着打，否则作废重发
    if (this.d.stage === 'playing' && this.d.game && this.d.game.phase !== 'over' && this.d.pauseSeq !== this.d.game.seq) {
      this.d.game = null;
      this.startHand(true);
    }
  }

  static create(code: string, io: RoomIO, timing: TimingConfig = DEFAULT_TIMING, mode: DdzMode = 'classic'): DdzRoom {
    return new DdzRoom(io, {
      v: 1, kind: 'ddz', code, seats: [null, null, null, null], host: '', handNo: 0, stage: 'lobby', game: null,
      ready: [false, false, false, false], history: [], lastActive: io.now(), mode, bidMode: 'score',
    }, timing);
  }

  /** 这桌几个人 */
  get n(): number { return this.d.mode === 'four' ? 4 : 3; }
  private seatIdx(): number[] { return Array.from({ length: this.n }, (_, i) => i); }

  seatOf(pid: string): number { return this.d.seats.findIndex((s) => s?.pid === pid); }
  humansOnline(): number { return this.d.seats.filter((s) => s && !s.bot && s.online).length; }
  private otherHumansOnline(s: number): boolean { return this.d.seats.some((x, i) => i !== s && x && !x.bot && x.online); }
  private isHost(pid: string) { return this.d.host === pid; }

  private freeSeat(allowBot: boolean): number {
    let s = this.seatIdx().find((i) => this.d.seats[i] === null) ?? -1;
    if (s < 0 && allowBot) s = this.seatIdx().find((i) => this.d.seats[i]?.bot) ?? -1;
    return s;
  }

  connect(pid: string, name: string, acct?: Acct | null): string | null {
    if (acct) name = acct.name;
    let s = this.seatOf(pid);
    if (s >= 0) {
      const seat = this.d.seats[s]!;
      seat.online = true;
      this.thaw();
      if (this.d.stage === 'result' && this.d.offReady?.includes(s)) { this.d.ready[s] = false; this.d.offReady = this.d.offReady.filter((x) => x !== s); }
      if (acct !== undefined) { seat.uid = acct?.uid; seat.akey = acct?.key; }
      if (name) seat.name = name;
      // 掉线时倒计时被缩短；连回来把原来剩的时间还给他
      const g = this.d.game;
      if (g && this.d.stage === 'playing' && g.turn === s && this.beforeHurry && this.deadline) { this.deadline = Math.max(this.deadline, this.beforeHurry); this.beforeHurry = 0; }
    } else {
      s = this.freeSeat(this.d.stage !== 'playing');
      if (s < 0) return 'full';
      this.d.seats[s] = { pid, name: name || '玩家' + (s + 1), bot: false, online: true, score: 0, auto: false, timeouts: 0, ...(acct ? { uid: acct.uid, akey: acct.key } : {}) };
      this.lastChat[s] = -1e15;
      this.unqueue(pid);
      if (this.d.stage === 'result') { this.d.ready[s] = false; this.announceJoin(s); }
    }
    const hostSeat = this.d.seats.find((x) => x?.pid === this.d.host && !x.bot);
    if (!this.d.host || !hostSeat || (this.d.stage === 'lobby' && !hostSeat.online)) this.d.host = pid;
    this.touch(true);
    return null;
  }

  canSeat(pid: string): boolean {
    return this.seatOf(pid) >= 0 || this.freeSeat(this.d.stage !== 'playing') >= 0;
  }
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
  private seatQueue() {
    const q = this.d.queue;
    while (q?.length) {
      const s = this.freeSeat(this.d.stage !== 'playing');
      if (s < 0) return;
      const e = q.shift()!;
      if (this.seatOf(e.pid) >= 0) continue;
      this.d.seats[s] = { pid: e.pid, name: e.name || '玩家' + (s + 1), bot: false, online: false, score: 0, auto: false, timeouts: 0, ...(e.uid ? { uid: e.uid, akey: e.akey } : {}) };
      this.lastChat[s] = -1e15;
      if (this.d.stage === 'result') { this.d.ready[s] = true; (this.d.offReady ??= []).push(s); }
      if (!this.d.host) this.d.host = e.pid;
      this.io.sendWatcher?.(e.pid, JSON.stringify({ t: 'seated', seat: s }));
      this.announceJoin(s);
    }
  }
  private announceJoin(s: number) {
    const msg = JSON.stringify({ t: 'joined', seat: s, name: this.d.seats[s]!.name });
    for (const x of this.d.seats) if (x && !x.bot && x.online && x.pid !== this.d.seats[s]!.pid) this.io.send(x.pid, msg);
    if (this.io.watchers() > 0) this.io.sendWatchers(msg);
  }

  disconnect(pid: string) {
    const s = this.seatOf(pid);
    if (s < 0) return;
    this.d.seats[s]!.online = false;
    // 正轮到另一个在线真人：桌上可能只剩他一个真人了，重算他的时限（只剩一个真人不限时）
    const g = this.d.game;
    if (g && this.d.stage === 'playing' && g.turn !== s) {
      const cur = this.d.seats[g.turn];
      if (cur && !cur.bot && cur.online) this.deadlineKey = '';
    }
    if (this.d.stage === 'lobby' && this.d.host === pid) {
      const nx = this.d.seats.find((x) => x && !x.bot && x.online)?.pid;
      if (nx) { this.d.host = nx; this.persist(); }
    }
    this.hurry(s);
    this.touch(this.d.stage !== 'playing');
  }

  private watchTimer: unknown = null;
  watchersChanged() {
    if (this.watchTimer !== null) return;
    this.watchTimer = this.io.setTimer(500, () => {
      this.watchTimer = null;
      const msg = JSON.stringify({ t: 'watchers', n: this.io.watchers() });
      for (const seat of this.d.seats) if (seat && !seat.bot && seat.online) this.io.send(seat.pid, msg);
      if (this.io.watchers() > 0) this.io.sendWatchers(msg);
    });
  }
  watcherJoined(sendOne: (msg: string) => void) {
    sendOne(JSON.stringify(this.view(-1)));
    this.watchersChanged();
  }

  handle(pid: string, m: DdzClientMsg): string | null {
    const s = this.seatOf(pid);
    if (s < 0) return 'notInRoom';
    const seat = this.d.seats[s]!;
    switch (m.t) {
      case 'act': {
        const g = this.d.game;
        if (!g || this.d.stage !== 'playing') return 'notStarted';
        const err = act(g, s, m.a, this.io.rnd);
        if (err) return err;
        seat.timeouts = 0;
        this.d.idleFrom = undefined;
        this.afterAction();
        return null;
      }
      case 'addBot': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (this.d.stage === 'playing') return 'notDuringHand';
        const i = m.seat !== undefined && m.seat >= 0 && m.seat < this.n ? m.seat : this.freeSeat(false);
        if (i < 0 || this.d.seats[i]) return 'noSeat';
        this.d.seats[i] = this.makeBot(i, 0);
        this.d.ready[i] = true;
        this.touch(true);
        return null;
      }
      case 'removeBot': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (this.d.stage === 'playing') return 'notDuringHand';
        const t = this.d.seats[m.seat];
        if (!t || !t.bot) return 'notBot';
        this.d.seats[m.seat] = null;
        this.touch(true);
        return null;
      }
      case 'sit': {
        // 只在局与局之间，坐空位或顶掉电脑；真人之间换座这一版不做
        if (this.d.stage === 'playing') return 'notDuringHand';
        const to = m.seat;
        if (!Number.isInteger(to) || to < 0 || to >= this.n || to === s) return null;
        const t = this.d.seats[to];
        if (t && !t.bot) return 'seatTaken';
        if (!(this.d.picked ??= []).includes(pid)) this.d.picked.push(pid);
        this.swapSeats(s, to);
        this.touch(true);
        return null;
      }
      case 'start': {
        if (this.d.stage !== 'lobby') return 'started';
        if (!this.isHost(pid)) return 'hostOnly';
        this.randomSoloSeat();
        for (const i of this.seatIdx()) if (!this.d.seats[i]) { this.d.seats[i] = this.makeBot(i, 0); this.d.ready[i] = true; }
        this.startHand(false);
        return null;
      }
      case 'mode': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (m.v !== 'classic' && m.v !== 'four') return 'unknown';
        if (m.v === 'four' && !DdzRoom.allowFour) return 'fourOff';
        if (this.d.stage === 'playing') return 'notDuringHand';
        if (m.v === this.d.mode) return null;
        if (m.v === 'classic') {
          // 4 → 3：第 4 个位子上的人挪到前 3 个的空位或电脑位上；没地方挪就不能换
          const x = this.d.seats[3];
          if (x && !x.bot) {
            const to = [0, 1, 2].find((i) => !this.d.seats[i] || this.d.seats[i]!.bot);
            if (to === undefined) return 'seatTaken';
            this.swapSeats(3, to);
          }
          this.d.seats[3] = null;
          this.d.ready[3] = false;
        }
        this.d.mode = m.v;
        // 换了人数：累计分和往局记录对不上了，清零
        for (const x of this.d.seats) if (x) x.score = 0;
        this.d.history = [];
        if (this.d.stage === 'result') { this.d.stage = 'lobby'; this.d.game = null; this.d.played = undefined; }
        this.touch(true);
        return null;
      }
      case 'bidMode': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (m.v !== 'score' && m.v !== 'rob') return 'unknown';
        if (this.d.stage === 'playing') return 'notDuringHand';
        this.d.bidMode = m.v;
        this.touch(true);
        return null;
      }
      case 'pace': {
        if (!this.isHost(pid)) return 'hostOnly';
        if (!PACES.includes(m.v)) return 'unknown';
        this.d.pace = m.v;
        const g = this.d.game;
        if (g && this.d.stage === 'playing' && this.d.seats[g.turn]?.bot && this.deadline) this.deadline = this.io.now() + this.delayFor(g.turn, g);
        this.touch(true);
        return null;
      }
      case 'auto': {
        if (seat.auto || this.d.stage !== 'playing') return null;
        seat.auto = true;
        const g = this.d.game;
        if (g && g.turn === s) this.deadline = this.io.now() + this.delayFor(s, g);
        this.touch(false);
        return null;
      }
      case 'unauto': {
        if (!seat.auto) return null;
        seat.auto = false; seat.timeouts = 0;
        const g = this.d.game;
        if (g && this.d.stage === 'playing' && g.turn === s && this.deadline) this.deadline = this.io.now() + this.delayFor(s, g);
        this.touch(false);
        return null;
      }
      case 'next': {
        if (this.d.stage !== 'result') return null;
        this.d.ready[s] = true;
        seat.auto = false; seat.timeouts = 0;
        this.touch(true);
        return null;
      }
      case 'leave': {
        if (this.d.stage === 'lobby') this.d.seats[s] = null;
        else if (this.d.stage === 'result') { this.d.seats[s] = this.makeBot(s, seat.score); this.d.ready[s] = true; }
        else { seat.online = false; seat.auto = true; this.hurry(s); }
        if (this.d.host === pid) this.d.host = this.d.seats.find((x) => x && !x.bot && x.online)?.pid ?? '';
        this.touch(true);
        return null;
      }
      case 'rename': {
        if (seat.uid) return 'accountName';
        if (typeof m.name === 'string' && Array.from(m.name.normalize('NFKC').trim()).length > MAX_NAME) return 'nameLen';
        const nm = cleanName(m.name);
        if (!nm) return typeof m.name === 'string' && m.name.trim() ? 'nameReserved' : 'emptyName';
        if (nm === seat.name) return 'nameSame';
        seat.name = nm;
        this.touch(true);
        return null;
      }
      case 'emote': {
        if (!Number.isInteger(m.e) || m.e < 0 || m.e >= EMOTES.length) return 'noEmote';
        if (!Number.isInteger(m.to) || m.to < 0 || m.to >= this.n || m.to === s || !this.d.seats[m.to]) return 'noTarget';
        const now = this.io.now();
        if (now - this.lastChat[s] < CHAT_COOLDOWN_MS) return 'tooFast';
        this.lastChat[s] = now;
        const text = JSON.stringify({ t: 'emote', seat: s, e: m.e, to: m.to });
        for (const x of this.d.seats) if (x && !x.bot && x.online) this.io.send(x.pid, text);
        this.io.sendWatchers(text);
        return null;
      }
    }
    return 'unknown';
  }

  private makeBot(i: number, score: number): Seat {
    const used = new Set(this.d.seats.map((x) => x?.name));
    const name = BOT_NAMES.find((nm) => !used.has(nm)) ?? '电脑' + (i + 1);
    return { pid: 'bot-' + i + '-' + Math.floor(this.io.rnd() * 1e9), name, bot: true, online: true, score, auto: false, timeouts: 0, ai: { model: 'rule', persona: '' } };
  }

  /** 人带着累计分换位子；往局记录里的输赢也跟着人走 */
  /** 单人房第一局开局前：唯一的真人随机换个座位（地主照样按叫分定，只随机座位顺序）。选过座、多人房、打过局的不动 */
  private randomSoloSeat() {
    const d = this.d;
    if (d.handNo !== 0 || d.history.length) return;
    const humans = this.seatIdx().filter((i) => d.seats[i] && !d.seats[i]!.bot);
    if (humans.length !== 1) return;
    const s = humans[0];
    if (d.picked?.includes(d.seats[s]!.pid)) return;
    const to = Math.min(this.n - 1, Math.floor(this.io.rnd() * this.n));
    if (to !== s) this.swapSeats(s, to);
    // 随机过一次就定下来：第一局作废重开（handNo 退回 0）时不再重新随机（规则会话 12-14，照麻将 -58）
    (d.picked ??= []).push(d.seats[to]!.pid);
  }
  private swapSeats(a: number, b: number) {
    const d = this.d;
    [d.seats[a], d.seats[b]] = [d.seats[b], d.seats[a]];
    [d.ready[a], d.ready[b]] = [d.ready[b], d.ready[a]];
    const m = (i: number) => (i === a ? b : i === b ? a : i);
    for (const h of d.history) {
      [h.money[a], h.money[b]] = [h.money[b], h.money[a]];
      h.landlord = m(h.landlord);
    }
  }

  modelList(): ModelEntry[] { return []; }

  resume() {
    const g = this.d.game;
    if (g && this.d.stage === 'playing' && g.phase !== 'over' && this.humansOnline() === 0) {
      if (this.d.pauseSeq !== g.seq) { this.d.pauseSeq = g.seq; this.persist(); }
      return;
    }
    this.schedule();
  }

  private startHand(aborted: boolean) {
    this.d.pauseSeq = -1;
    this.d.idleFrom = undefined;
    const R = rulesFor(this.d.mode, { bidMode: this.d.bidMode });
    const first = this.d.first !== undefined && this.d.first < R.players ? this.d.first : Math.floor(this.io.rnd() * R.players);
    this.d.game = newGame(R, first, this.io.rnd);
    this.d.gid = `${this.d.code}-${this.io.now()}-${this.d.handNo}`;
    this.d.stage = 'playing';
    if (!aborted) this.d.handNo++;
    this.d.ready = [false, false, false, false];
    this.deadlineKey = '';
    this.deadline = 0;
    this.persist();
    this.afterAction();
  }

  private finishHand() {
    const g = this.d.game!;
    const r = g.result!;
    this.d.idleFrom = undefined;
    r.money.forEach((m, i) => { this.d.seats[i]!.score += m; });
    this.d.history.push({ no: this.d.handNo, landlord: g.landlord, landlordWon: r.landlordWon, mult: r.mult, money: [...r.money] });
    if (this.d.history.length > 100) this.d.history.shift();
    this.recordAccounts(g);
    this.d.first = (g.first + 1) % this.n; // 先叫的人按出牌顺序轮换（QQ 游戏，DDZ.md 1.2）
    this.d.stage = 'result';
    this.d.ready = this.d.seats.map((x, i) => i >= this.n || !x || x.bot || !x.online);
    this.d.offReady = this.d.seats.flatMap((x, i) => (i < this.n && x && !x.bot && !x.online ? [i] : []));
    this.d.played = this.d.seats.map((x) => x && { pid: x.pid, name: x.name, bot: x.bot });
    this.seatQueue();
    this.clearTimer();
    this.persist();
  }

  private recordAccounts(g: DdzGame) {
    const r = g.result!;
    const recs: PlayRecord[] = [];
    this.d.seats.forEach((x, s) => {
      if (!x?.uid || x.bot || s >= this.n) return;
      const landlord = s === g.landlord;
      const won = landlord === r.landlordWon;
      recs.push({
        uid: x.uid, key: x.akey, gid: this.d.gid ?? `${this.d.code}-${this.d.handNo}`, at: this.io.now(), room: this.d.code,
        game: 'ddz', tiles: g.rules.players as 13 | 16, wind: landlord ? 0 : 1, won, zimo: (r.spring || r.antiSpring) && won,
        net: r.money[s], points: r.mult,
        mates: this.d.seats.flatMap((y, t) => (y && t !== s && t < this.n ? [{ name: y.name, bot: y.bot, wind: t === g.landlord ? 0 : 1, ...(y.uid && !y.bot ? { uid: y.uid } : {}) }] : [])),
      });
    });
    if (recs.length) this.io.record?.(recs);
  }

  private maybeNextHand(): boolean {
    if (this.d.stage !== 'result') return false;
    const allReady = this.seatIdx().every((i) => { const x = this.d.seats[i]; return !x || this.d.ready[i] || x.bot || !x.online; });
    if (!(allReady && this.humansOnline() > 0)) return false;
    for (const i of this.seatIdx()) if (!this.d.seats[i]) { this.d.seats[i] = this.makeBot(i, 0); this.d.ready[i] = true; }
    this.startHand(false);
    return true;
  }

  private afterAction() {
    const g = this.d.game;
    if (g && g.phase === 'over' && this.d.stage === 'playing') this.finishHand();
    this.schedule();
    this.broadcast();
  }

  private schedule() {
    this.clearTimer();
    const g = this.d.game;
    if (!g || this.d.stage !== 'playing' || g.phase === 'over') return;
    if (this.idleTooLong()) { this.voidHand(); return; }
    if (this.humansOnline() === 0) {
      this.markIdle();
      if (this.d.pauseSeq !== g.seq) { this.d.pauseSeq = g.seq; this.persist(); }
      if (!this.pausedAt) this.pausedAt = this.io.now();
      return;
    }
    this.thaw();
    const now = this.io.now();
    const key = 'p' + g.seq;
    if (this.deadlineKey !== key) {
      this.deadline = now + this.delayFor(g.turn, g);
      const seat = this.d.seats[g.turn];
      this.beforeHurry = seat && !seat.bot && !seat.online && !seat.auto ? now + this.humanDelay(g.turn, g) : 0;
      this.deadlineKey = key;
    }
    if (!Number.isFinite(this.deadline)) {
      // 只等一个在线真人：不设闹钟（满 voidMs 作废），先存暂停点，DO 睡过去醒来接着打
      this.markIdle();
      if (this.d.pauseSeq !== g.seq) { this.d.pauseSeq = g.seq; this.persist(); }
      this.timer = this.io.setTimer(Math.max(0, this.d.idleFrom! + this.timing.voidMs - now), () => { this.timer = null; if (this.idleTooLong()) this.voidHand(); else this.schedule(); });
      return;
    }
    if (this.d.idleFrom !== undefined) this.d.idleFrom = undefined;
    if ((this.d.pauseSeq ?? -1) >= 0) { this.d.pauseSeq = -1; this.persist(); }
    this.timer = this.io.setTimer(Math.max(0, this.deadline - now), () => this.onTimer());
  }

  private markIdle() { if (this.d.idleFrom === undefined) { this.d.idleFrom = this.io.now(); this.persist(); } }
  private idleTooLong(): boolean { return this.d.idleFrom !== undefined && this.io.now() - this.d.idleFrom >= this.timing.voidMs; }

  private voidHand() {
    this.clearTimer();
    if (this.d.handNo > 0) this.d.handNo--;
    this.deadline = 0; this.deadlineKey = ''; this.pausedAt = 0;
    const d = this.d;
    d.game = null; d.stage = 'lobby'; d.idleFrom = undefined; d.pauseSeq = -1;
    d.ready = [false, false, false, false];
    d.played = undefined;
    for (const x of d.seats) if (x) { x.auto = false; x.timeouts = 0; }
    const msg = JSON.stringify({ t: 'notice', key: 'handVoid' });
    for (const x of d.seats) if (x && !x.bot && x.online) this.io.send(x.pid, msg);
    this.touch(true);
  }

  private delayFor(s: number, g: DdzGame): number {
    const seat = this.d.seats[s]!;
    const T = this.timing;
    if (seat.bot) return (g.phase === 'play' ? T.paceMs[this.d.pace ?? 'normal'] ?? 0 : 0) + T.botMinMs + Math.floor(this.io.rnd() * (T.botMaxMs - T.botMinMs));
    if (!seat.online || seat.auto) return T.offlineMs;
    return this.humanDelay(s, g);
  }
  private humanDelay(s: number, g: DdzGame): number {
    if (!this.otherHumansOnline(s)) return Infinity;
    // 测试用的快速计时（FAST_BOTS）沿用麻将的 turnMs 比例
    const scale = this.timing.turnMs / DEFAULT_TIMING.turnMs;
    return Math.round((g.phase === 'bid' ? BID_MS : TURN_MS) * scale);
  }

  private onTimer() {
    this.timer = null;
    const g = this.d.game;
    if (!g || this.d.stage !== 'playing' || g.phase === 'over') return;
    const s = g.turn;
    const seat = this.d.seats[s]!;
    // 真人（在线超时、掉线、托管都算）叫地主：一律替他「不叫」，不替人担当地主的风险；也不进托管
    if (!seat.bot && g.phase === 'bid') {
      act(g, s, { type: 'bid', v: 0 }, this.io.rnd);
      this.afterAction();
      return;
    }
    if (!seat.bot && seat.online && !seat.auto) {
      seat.timeouts++;
      seat.auto = true;
    }
    const a = decide(g, s);
    if (act(g, s, a, this.io.rnd)) {
      // 电脑出错（不该发生）：能不要就不要，不然出最小的一张
      if (act(g, s, { type: 'pass' }, this.io.rnd)) act(g, s, { type: 'play', cards: [g.hands[s].slice().sort((x, y) => (x % 54) - (y % 54))[0]] }, this.io.rnd);
    }
    this.afterAction();
  }

  private thaw() {
    if (!this.pausedAt) return;
    const dt = this.io.now() - this.pausedAt;
    this.pausedAt = 0;
    if (dt <= 0) return;
    if (this.deadline && Number.isFinite(this.deadline)) this.deadline += dt;
    if (this.beforeHurry && Number.isFinite(this.beforeHurry)) this.beforeHurry += dt;
  }
  private hurry(s: number) {
    const g = this.d.game;
    if (!g || this.d.stage !== 'playing' || g.turn !== s || !this.deadline) return;
    this.beforeHurry = this.deadline;
    this.deadline = Math.min(this.deadline, this.io.now() + this.timing.offlineMs);
  }

  private clearTimer() { if (this.timer !== null) { this.io.clearTimer(this.timer); this.timer = null; } }
  private touch(persist: boolean) {
    this.d.lastActive = this.io.now();
    if (this.d.stage !== 'playing') this.seatQueue();
    if (this.maybeNextHand()) return;
    if (persist) this.persist();
    this.schedule();
    this.broadcast();
  }
  private persist() { this.io.persist(this.d as never); }

  broadcast() {
    const watchers = this.io.watchers();
    const out = new Map<string, string>();
    for (let s = 0; s < 4; s++) {
      const seat = this.d.seats[s];
      if (seat && !seat.bot && seat.online) out.set(seat.pid, JSON.stringify(this.view(s, watchers)));
    }
    if (this.io.sendEach) this.io.sendEach(out);
    else for (const [pid, msg] of out) this.io.send(pid, msg);
    if (watchers > 0) this.io.sendWatchers(JSON.stringify(this.view(-1, watchers)));
  }

  setAcctName(uid: number, name: string) {
    let hit = false;
    for (const x of this.d.seats) if (x && !x.bot && x.uid === uid && x.name !== name) { x.name = name; hit = true; }
    for (const q of this.d.queue ?? []) if (q.uid === uid && q.name !== name) { q.name = name; hit = true; }
    if (hit) this.touch(true);
  }

  /** 每个人看到的状态：别人的手牌只给张数；观战（me = -1）谁的手牌都看不到；结算时全亮 */
  view(me: number, watchers?: number) {
    const d = this.d, g = d.game;
    const watcher = me < 0;
    const seats = d.seats.slice(0, this.n).map((x) => x && { name: x.name, bot: x.bot, online: x.online, score: x.score, auto: x.auto });
    const base = {
      t: 'state' as const, game: 'ddz' as const, code: d.code, me, host: !watcher && d.seats[me]?.pid === d.host, seats,
      stage: d.stage, handNo: d.handNo, ready: d.ready.slice(0, this.n), watchers: watchers ?? this.io.watchers(),
      mode: d.mode, bidMode: d.bidMode, pace: d.pace ?? 'normal',
      voidLeft: d.stage === 'playing' && d.idleFrom !== undefined ? Math.max(0, d.idleFrom + this.timing.voidMs - this.io.now()) : 0,
      played: d.stage === 'result' && d.played ? d.played.slice(0, this.n).map((x, i) => x && { name: x.name, bot: x.bot, moved: x.pid !== d.seats[i]?.pid }) : undefined,
      history: d.history.slice(-20),
    };
    if (!g) return { ...base, g: null };
    const over = g.phase === 'over';
    const myTurn = !watcher && g.turn === me && !over;
    const now = this.io.now();
    const turnSeat = d.seats[g.turn];
    return {
      ...base,
      g: {
        seq: g.seq, phase: g.phase, turn: g.turn, first: g.first, landlord: g.landlord,
        counts: g.hands.map((h) => h.length),
        hand: watcher ? null : g.hands[me],
        bottom: g.landlord >= 0 ? g.bottom : null,
        bid: { said: g.bid.said, best: g.bid.best, stage: g.bid.stage, robs: g.bid.robs, caller: g.bid.caller },
        bidMult: g.bidMult, bombs: g.bombs, mult: currentMult(g),
        lead: g.lead ? { seat: g.lead.seat, cards: g.lead.cards, type: g.lead.combo.type } : null,
        round: g.round.map((x) => (x === null ? null : x === 'pass' ? 'pass' : { cards: x.cards, type: x.combo.type, bomb: x.combo.power > 0 })),
        played: g.played,
        legal: myTurn ? {
          bids: g.phase === 'bid' ? (g.rules.bidMode === 'rob' ? [0, 1] : [0, ...Array.from({ length: g.rules.maxBid - g.bid.best }, (_, i) => g.bid.best + 1 + i)]) : [],
          canPass: g.phase === 'play' && !!g.lead && g.lead.seat !== me,
          hints: g.phase === 'play' ? hints(g, me) : [],
        } : null,
        turnLeft: turnSeat && !turnSeat.bot && !turnSeat.auto && turnSeat.online && this.deadline && Number.isFinite(this.deadline) && !over ? Math.max(0, this.deadline - now) : 0,
        evs: g.events.slice(-8),
        result: g.result,
        rules: { maxBid: g.rules.maxBid, bidMode: g.rules.bidMode, players: g.rules.players },
      },
    };
  }
}

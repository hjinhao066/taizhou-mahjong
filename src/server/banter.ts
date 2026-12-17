// 电脑主动说话：嘲讽、鼓励、起哄（老大 12-12：要斗地主那种热闹劲）。
// 只用既定的快捷语和表情（PHRASES / EMOTES），按事件触发 + 随机 + 性格偏好。
// 限流：每个电脑每局 2–3 句（表情也算一句），全桌两句之间至少隔 6–8 秒，语音不叠。
// 不泄露牌情：普通开场白不看真实手牌；只对亮出来的东西（碰、杠、白板）起哄。

import { MEMORY_FIRST } from '../engine/chat';
import { isTenpai, type Game } from '../engine/game';
import { kindOf } from '../engine/tiles';
import { discardWaits } from '../engine/waits';

/** 赖子梗（老大 12-14）：开局按电脑手里的赖子说一句。这几句故意说真手牌（老大要的热闹），所以只在这里用，大模型不许选 */
export const WILD_NONE = 25, WILD_MANY = 26, WILD_TING = 27;
/** 0 个赖子很常见（约七成），只按这个概率开口，不然每局都刷 */
export const WILD_NONE_P = 0.12;
/** 整桌开局最多几句（每个电脑最多一句） */
export const WILD_OPEN_MAX = 2;

/** 起手听没听：庄家多一张，打掉某张能听就算；闲家直接看听不听 */
function dealtTenpai(g: Game, s: number): boolean {
  const h = g.p[s].hand;
  if (s !== g.dealer) return isTenpai(g, s);
  return discardWaits(h, h, g.deKind, g.flowerKind, g.whiteAs ?? -1).size > 0;
}

/** 开局赖子梗：没有得（无赖子版）不说；听牌说 p27，3 个及以上赖子说 p26，0 个赖子按概率说 p25。
 *  每个电脑最多一句，整桌最多两句，按听牌 > 多赖子 > 没赖子排 */
export function wildOpening(g: Game, bots: boolean[], rnd: () => number): { seat: number; p: number }[] {
  if (g.deKind < 0 || g.rules.wilds === false || g.phase === 'over') return [];
  const out: { seat: number; p: number; rank: number }[] = [];
  for (let s = 0; s < 4; s++) {
    if (!bots[s]) continue;
    const w = g.p[s].hand.filter((t) => kindOf(t) === g.deKind).length;
    if (dealtTenpai(g, s)) out.push({ seat: s, p: WILD_TING, rank: 0 });
    else if (w >= 3) out.push({ seat: s, p: WILD_MANY, rank: 1 });
    else if (w === 0 && rnd() < WILD_NONE_P) out.push({ seat: s, p: WILD_NONE, rank: 2 });
  }
  return out.sort((a, b) => a.rank - b.rank || a.seat - b.seat).slice(0, WILD_OPEN_MAX).map(({ seat, p }) => ({ seat, p }));
}

/** 句子分类 → PHRASES 下标（见 src/engine/chat.ts） */
export const LINES = {
  envy: [14, 8],              // 你的牌也太好了吧 / 你这牌打得太精了
  envyKong: [20, 14, 22],         // 又开杠，发财了啊 / 你的牌也太好了吧
  opening: [3, 5, 7, 11, 12, 21, 24], // 约牌、讨彩头、开玩笑；抱怨只留给点炮后的本人
  wrapUp: [3, 12, 13, 24],    // 结算时不再要牌、催牌
  filler: [7, 12, 11, 9, 24],     // 打一张好牌嘛 / 和你们打牌真开心 / 财神快到 / 稍等，我想想
  hurry: [0, 16],             // 快点吧，我等到花儿都谢了 / 快点啊，别磨蹭了
  zimoCheer: [17, 8, 23],         // 好家伙，自摸了！ / 你这牌打得太精了
  dealtIn: [18, 4],           // 哈哈，放炮了吧 / 你是故意放炮的吧（嘲讽点炮的人）
  iDealt: [15, 2],            // 自己点炮：手气太差了 / 这把牌太臭了
  iWon: [1, 5],               // 不好意思，又要胡了 / 手气来了
  console: [19, 3],           // 没事，下把赢回来 / 别走，决战到天亮
  draw: [13, 3],              // 流局：再来一局 / 别走，决战到天亮
} as const;
export type Cat = keyof typeof LINES;

/** 表情下标（EMOTES）：0 点赞 1 送花 2 大笑 3 捂脸 4 卡布奇诺 5 放鞭炮 6 扔鸡蛋 7 砸番茄 8 雷劈 9 比心 */
export interface Persona {
  /** 每局说几句（含表情）：[最少, 最多] */
  quota: [number, number];
  /** 触发后真开口的概率倍数（话痨大，冷面小） */
  talk: number;
  /** 各分类里偏好的句子（排前面的更常用）；没写的分类用 LINES 默认 */
  prefer: Partial<Record<Cat, number[]>>;
  /** 真人吃碰后甩的表情 */
  emotes: number[];
}

/** 按性格分（PERSONAS 见 src/server/ai/catalog.ts）。表格同时写进 README 的「电脑说话」一节 */
export const PERSONA_TALK: Record<string, Persona> = {
  话痨阿姨: { quota: [3, 3], talk: 1.4, prefer: { filler: [12, 7, 24], hurry: [0], console: [19], envy: [14] }, emotes: [1, 4, 2, 9] },
  激进赌徒: { quota: [2, 3], talk: 1.1, prefer: { dealtIn: [18, 4], envyKong: [20, 22], iWon: [1] }, emotes: [6, 2, 5, 7] },
  稳健老手: { quota: [2, 2], talk: 0.8, prefer: { zimoCheer: [23], envy: [8], filler: [9, 7], console: [19] }, emotes: [0, 4] },
  冷面高手: { quota: [2, 2], talk: 0.6, prefer: { hurry: [16], envy: [8] }, emotes: [3, 4, 8] },
};
const DEFAULT: Persona = { quota: [2, 3], talk: 1, prefer: {}, emotes: [0, 2] };

export const GAP_MIN_MS = 6000, GAP_MAX_MS = 8000;
/** 真人想多久开始催 */
export const NAG_MIN_MS = 12000, NAG_MAX_MS = 14000;

/** mem：上局记忆那一句（hand-memory.ts）。只有带 mem 的才能用 MEMORY_FIRST 以后的编号，别的来源（闲聊、大模型）一律挡掉 */
export type Utter = { seat: number; kind: 'say'; p: number; mem?: true; opening?: boolean } | { seat: number; kind: 'emote'; e: number; to: number };

/** 一局里的说话状态（不进存档：DO 重启后这局最多少说几句，无所谓） */
export class Banter {
  quota = [0, 0, 0, 0];
  said = [0, 0, 0, 0];
  /** 全桌最近一次出声（电脑或真人）的时间 */
  lastAt = -1e15;
  /** 下一句至少要等到这个时间 */
  gap = GAP_MIN_MS;
  /** 排着队等限流的话（同一时间最多留几句，过期就扔） */
  queue: { at: number; u: Utter; until: number }[] = [];
  private spoken = new Set<number>();
  private recentOpenings: number[] = []; // 同桌跨局，只记真正播出的普通开场白
  private envied = new Set<string>();

  constructor(public rnd: () => number) {}

  persona(name: string | undefined): Persona { return (name && PERSONA_TALK[name]) || DEFAULT; }

  newHand(bots: (string | null)[]) {
    this.said = [0, 0, 0, 0];
    this.queue = [];
    this.envied.clear();
    this.spoken.clear();
    this.quota = bots.map((p) => {
      if (p === null) return 0;
      const [a, b] = this.persona(p).quota;
      return a + Math.floor(this.rnd() * (b - a + 1));
    });
  }

  left(s: number) { return this.quota[s] - this.said[s]; }

  private used(p: number) {
    return this.spoken.has(p) || this.queue.some(({ u }) => u.kind === 'say' && u.p === p);
  }

  /** 先排除全桌已说和待说的句子，再看性格偏好。这个场景没新话时就不说。 */
  pick(_s: number, persona: string | undefined, cat: Cat): number {
    const available: number[] = LINES[cat].filter(p => !this.used(p) && (cat !== 'opening' || !this.recentOpenings.includes(p)));
    if (!available.length) return -1;
    const pref = this.persona(persona).prefer[cat]?.filter(p => available.includes(p));
    const pool = pref?.length && this.rnd() < 0.7 ? pref : available;
    return pool[Math.floor(this.rnd() * pool.length)];
  }

  /** 这一刻能不能出声（全桌间隔） */
  canSpeak(now: number) { return now - this.lastAt >= this.gap; }

  /** 真的出声了（电脑或真人）：记时间，下一句的间隔重新随机 */
  spoke(now: number, u?: Utter) {
    this.lastAt = now;
    this.gap = GAP_MIN_MS + Math.floor(this.rnd() * (GAP_MAX_MS - GAP_MIN_MS));
    if (!u) return;
    this.said[u.seat]++;
    if (u.kind === 'say') {
      this.spoken.add(u.p);
      if (u.opening) this.recentOpenings = [...this.recentOpenings.slice(-2), u.p];
    }
  }

  /** 按概率决定开不开口：base × 性格倍数；配额用完就不说 */
  roll(s: number, persona: string | undefined, base: number) {
    return this.left(s) > 0 && this.rnd() < Math.min(1, base * this.persona(persona).talk);
  }

  /** 一件事只起哄一次（比如同一个人亮第 3 张白板不再说） */
  once(key: string) { if (this.envied.has(key)) return false; this.envied.add(key); return true; }

  /** 放进队列：等到 at 以后、满足间隔再说；过了 until 还没说就算了 */
  enqueue(u: Utter, at: number, until: number, stack = false) {
    if (u.kind === 'say' && (u.p < 0 || this.used(u.p))) return;
    if (u.kind === 'say' && (u.p >= MEMORY_FIRST) !== !!u.mem) return; // 记忆专用编号只给记忆句用，记忆句也只能用专用编号
    if (!stack && this.queue.some((q) => q.u.seat === u.seat)) return; // 打牌中一个人别排两句（结算页补话可以叠）
    if (this.left(u.seat) - this.queue.filter((q) => q.u.seat === u.seat).length <= 0) return;
    this.queue.push({ at, u, until });
    this.queue.sort((a, b) => a.at - b.at);
  }

  /** 队首能说的那句（不移除过期以外的）。hold 返回 true 的这一刻不能说（比如正在吃碰胡、局已结束），留在队里等下次 */
  next(now: number, hold?: (u: Utter) => boolean): Utter | null {
    this.queue = this.queue.filter((q) => q.until >= now && this.left(q.u.seat) > 0);
    if (!this.queue.length || !this.canSpeak(now)) return null;
    const i = this.queue.findIndex((q) => q.at <= now && !hold?.(q.u));
    return i < 0 ? null : this.queue.splice(i, 1)[0].u;
  }

  /** 扔掉还没说的记忆句（局结束、作废、离桌换人时：不许结算后补发）；返回有没有扔掉 */
  dropMem(): boolean {
    const n = this.queue.length;
    this.queue = this.queue.filter((q) => !(q.u.kind === 'say' && q.u.mem));
    return this.queue.length < n;
  }

  /** 下次该醒来看看队列的时间（没有就 Infinity）。hold 住的不算：它们等牌局事件（afterAction）放开，不用定时器空转 */
  wakeAt(hold?: (u: Utter) => boolean): number {
    const q = hold ? this.queue.find((x) => !hold(x.u)) : this.queue[0];
    return q ? Math.max(q.at, this.lastAt + this.gap) : Infinity;
  }
}

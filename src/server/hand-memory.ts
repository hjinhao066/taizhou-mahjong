// 智能牌友上局记忆：同一桌真实接着打的下一局，电脑偶尔自然地接一句「上把」的事。
// 只用公开的上局结果（谁胡、自摸还是放铳、流局、真连庄）和座位关系；不碰任何人的手牌，不编剧情。
// 首版只管单人桌（一个真人 + 三个电脑）：指代只有「你」（那个真人）和「我」（说话的电脑）两种，不会指错人。
// 只记本桌上一局，放在内存里：不存盘、不进账号、不按昵称认人，快照里也没有 pid、昵称、账号。
// 「还是不是同一个人」由 room.ts 按事件管：有人离桌、换座、换账号、换电脑和性格，当场忘掉上局，不靠开局时比座位。
// 句子和编号只在 src/engine/chat.ts 的 MEMORY_LINES 定义；只有这里能选，普通闲聊、大模型、玩家快捷语都选不到。
import { memoryNo, type MemCtx } from '../engine/chat';

export type { MemCtx };

/** 开局后等多久才说（避开发牌、掷骰的开场动画和头几手出牌音效），以及能等多久 */
export const MEM_DELAY_MS = 10_000, MEM_HOLD_MS = 35_000;

/** 上一局的公开结果快照（只在内存里，不带任何身份） */
export interface Prev {
  handNo: number;
  /** 下一局的庄家座位 */
  nextDealer: number;
  /** 每个座位是不是电脑、什么性格（真人 persona 为空） */
  seats: { bot: boolean; persona: string }[];
  /** 唯一的真人座位 */
  human: number;
  winner: number | null;
  how: string | null;
  from: number | null;
  /** 这一把打完后的连庄数（真连庄才 > 0） */
  streak: number;
}

interface SeatLike { bot: boolean; ai?: { persona: string } }
interface DataLike { seats: (SeatLike | null)[]; handNo: number; dealer: number }
interface ResultLike { winner: number | null; how: string | null; from: number | null; nextDealer: number; streak?: { after: number } }

const personaOf = (x: SeatLike) => (x.bot ? x.ai?.persona ?? '' : '');

/** 一局打完时拍快照：不是「恰好一个真人 + 三个电脑」就不记（首版只管单人桌） */
export function snapshot(d: DataLike, r: ResultLike): Prev | null {
  if (d.seats.length !== 4 || d.seats.some((x) => !x)) return null;
  const humans = d.seats.flatMap((x, i) => (!x!.bot ? [i] : []));
  if (humans.length !== 1) return null;
  return {
    handNo: d.handNo,
    nextDealer: r.nextDealer,
    seats: d.seats.map((x) => ({ bot: x!.bot, persona: personaOf(x!) })),
    human: humans[0],
    winner: r.winner,
    how: r.how,
    from: r.from,
    streak: Math.max(0, Math.floor(r.streak?.after ?? 0)),
  };
}

/** 现在开的这一局，局号、庄家、哪个座位是真人、电脑性格都还是上局的样子（兜底；换人的事 room.ts 已按事件忘掉了） */
export function sameTable(prev: Prev, d: DataLike): boolean {
  if (d.handNo !== prev.handNo || d.dealer !== prev.nextDealer) return false;
  return prev.seats.every((a, i) => { const b = d.seats[i]; return !!b && a.bot === b.bot && a.persona === personaOf(b); });
}

/** 这个电脑对上局能接哪种话；和他无关（别的电脑胡了、指代不清）返回 null */
export function contextOf(p: Prev, bot: number): MemCtx | null {
  if (bot === p.human || !p.seats[bot]?.bot) return null;
  const w = p.winner;
  if (w === null) return 'draw';
  const streak = p.streak > 0 && w === p.nextDealer;
  if (w === p.human) {
    if (streak) return 'hStreak';
    if (p.how === 'zimo') return 'hZimo';
    if (p.how === 'discard' && p.from === bot) return 'hWinOnMe';
    return 'hWon';
  }
  if (w !== bot) return null;
  if (streak) return 'bStreak';
  if (p.how === 'zimo') return 'bZimo';
  if (p.how === 'discard' && p.from === p.human) return 'bWinOnH';
  return 'bWon';
}

/** 同一局同一桌的专用随机数：不碰房间发牌和闲聊的随机数列 */
export function memorySeed(code: string, handNo: number): number {
  let h = 2166136261 >>> 0;
  for (const c of `mem|${code}|${handNo}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export interface MemPlan { seat: number; p: number; ctx: MemCtx }

/** 决定谁说哪句。left(s)：这个电脑本局还剩几句话的配额；quiet：连着有话可接却没说的次数（错过一次下次必说，保证常见结局能看到）。
 *  null = 没人能接；'quiet' = 能接但这次随机不说 */
export function plan(p: Prev, left: (seat: number) => number, rnd: () => number, quiet = 0): MemPlan | 'quiet' | null {
  const c = [0, 1, 2, 3].flatMap((s) => { const x = contextOf(p, s); return x && left(s) > 0 ? [{ s, x }] : []; });
  if (!c.length) return null; // 没人有话可接
  if (quiet < 1 && rnd() >= 0.5) return 'quiet'; // 这次有话可接但偶尔才说：记一次沉默
  const pick = c[Math.min(c.length - 1, Math.floor(rnd() * c.length))];
  const own = memoryNo(pick.x, p.seats[pick.s].persona);
  return { seat: pick.s, p: own >= 0 && rnd() < 0.7 ? own : memoryNo(pick.x), ctx: pick.x };
}

// 连庄和扔弹（RULES.md 5.6，老大 12-12 定：每连庄一次扔弹 +5，不做翻倍）
// 连庄数 n：现任庄家连续胡了几把。庄家胡 n+1；闲家胡或流局，庄家下庄，n 清零。
// 扔弹 = rengDanStep × n：这一把每家付给胡家的钱都另加扔弹（劣子封顶的 40 也加），未胡家之间互算不加。
import type { RuleConfig } from './config';
import type { Game, HandResult } from './game';
import type { Transfer } from './settle';

export interface StreakNote {
  /** 这一把开打时的连庄数（扔弹按它算） */
  before: number;
  /** 打完以后：庄家胡了 before + 1，否则 0 */
  after: number;
  dealer: number;
  /** 连着的庄被闲家胡牌打断（流局不算破庄：没人胡） */
  broken: boolean;
  /** 这一把每家多付给胡家的钱 */
  rengDan: number;
}
export type StreakTransfer = Transfer & { rengDan?: number };
export type StreakResult = HandResult & { streak?: StreakNote; rengDan?: number };

const whole = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);

export function rengDanOf(n: number, cfg: Pick<RuleConfig, 'rengDanStep'>): number {
  return whole(cfg.rengDanStep) * whole(n);
}

export function nextStreak(n: number, r: HandResult, dealer: number): number {
  return r.type === 'win' && r.winner === dealer ? whole(n) + 1 : 0;
}

/** 结算时套用：改 r 的转账和钱（扔弹为 0 时一分不动），记下连庄变化。同一份结算只套一次 */
export function applyStreak(r: HandResult, dealer: number, n: number, cfg: Pick<RuleConfig, 'rengDanStep'>): StreakNote {
  const R = r as StreakResult;
  if (R.streak) return R.streak;
  const before = whole(n);
  const won = r.type === 'win' && r.winner !== null;
  const rd = won ? rengDanOf(before, cfg) : 0;
  if (rd > 0 && r.winner !== null) {
    const w = r.winner;
    for (let s = 0; s < 4; s++) {
      if (s === w) continue;
      let t = r.transfers.find((x) => x.kind === 'win' && x.from === s && x.to === w) as StreakTransfer | undefined;
      if (!t) {
        // 胡家牌点是 0 时 settle 不出这一笔；扔弹照付
        t = { from: s, to: w, base: 0, half: false, liezi: false, money: 0, kind: 'win' };
        r.transfers.push(t);
      }
      t.money += rd;
      t.rengDan = rd;
      r.money[s] -= rd;
      r.money[w] += rd;
    }
    R.rengDan = rd;
  }
  const after = nextStreak(before, r, dealer);
  R.streak = { before, after, dealer, broken: won && r.winner !== dealer && before > 0, rengDan: rd };
  return R.streak;
}

// ---------- 房间用的薄挂钩（RoomData 里存 streak / streakPid / bestStreak） ----------
export interface StreakRoom {
  dealer: number;
  seats: ({ pid: string } | null)[];
  /** 现任庄家连庄数；旧存档没有按 0 */
  streak?: number;
  /** 这个连庄数属于谁（庄家座位换了人就从 0 开始） */
  streakPid?: string;
  /** 这个房间打出过的最高连庄 */
  bestStreak?: number;
}

/** 开新的一把之前：庄家座位上换了人，连庄数清零 */
export function beginStreak(d: StreakRoom) {
  const pid = d.seats[d.dealer]?.pid ?? '';
  if (d.streakPid !== pid) { d.streak = 0; d.streakPid = pid; }
}

/** 一把打完、记分之前：加扔弹，更新连庄数 */
export function settleStreak(d: StreakRoom, g: Game): StreakNote {
  const note = applyStreak(g.result!, g.dealer, d.streak ?? 0, g.rules);
  d.streak = note.after;
  d.bestStreak = Math.max(whole(d.bestStreak), note.after);
  // 下一把的庄家（连庄是同一个人，下庄是下一家，n 都对得上）
  d.streakPid = d.seats[g.result!.nextDealer]?.pid ?? '';
  return note;
}

/** 给前端：当前连庄数和这一把的扔弹 */
export function streakView(d: StreakRoom, cfg: Pick<RuleConfig, 'rengDanStep'>) {
  const n = whole(d.streak);
  return { streak: n, rengDan: rengDanOf(n, cfg) };
}

/** 房间战报（history）这一把：打完后的连庄数、这一把的扔弹 */
export function streakRecord(r: HandResult): { streak: number; rengDan: number } {
  const s = (r as StreakResult).streak;
  return { streak: s?.after ?? 0, rengDan: s?.rengDan ?? 0 };
}

/** 个人战绩：这一把是不是我坐庄胡的、连到了几庄 */
export function streakOfSeat(r: HandResult, seat: number): number {
  const s = (r as StreakResult).streak;
  return s && r.winner === seat && s.dealer === seat ? s.after : 0;
}

// 好友五局小赛：赛分只记在 RoomData.fs，随房间存档恢复。
// 内部按「人」记：身份 = pid + 账号标识（本房以 pid 为准，同 Room）。同浏览器同号重连、换座都跟分；
// 同号不同 pid（两台设备）是两行；同 pid 换号、换人是新的一行，不继承。发给前端的 view 里没有任何身份字段。
export const FIVE_HANDS = 5;

/** 发给前端（plan A）：无身份字段 */
export interface FiveRow {
  name: string; bot: boolean; mine: boolean;
  net: number; wins: number; best: number; streak: number; comeback: number;
  scores: (number | null)[]; rank: number;
}
export interface FiveView { count: number; done: boolean; rows: FiveRow[] }

/** 存档里的一行：id 只在服务器内部用，永远不进 view */
export interface FiveRec { id: string; name: string; bot: boolean; sc: (number | null)[]; w: number; st: number }
export interface FiveSeries {
  /** 本赛已结算局数（流局算，作废不算） */
  n: number;
  rows: FiveRec[];
  /** 当前这局开局时每个座位上是谁（结算按它记，不看结算时座位） */
  cur?: (FiveWho | null)[];
  /** 最近记过分的牌局编号：同一局不重复记 */
  gid?: string;
  /** 赛内连庄：庄家连续胡 */
  chain?: { id: string; n: number } | null;
}
export interface FiveSeat { pid: string; name: string; bot: boolean; uid?: number }
export interface FiveHand { winner: number | null; dealer: number; money: number[] }

/** 开局快照里的一个座位：结算按它记（含名字、是不是电脑），不看结算时坐的是谁 */
export interface FiveWho { id: string; name: string; bot: boolean }

export const fiveId = (x: FiveSeat): string => 'p' + x.pid + (!x.bot && x.uid ? ':u' + x.uid : '');

export const fiveDone = (fs: FiveSeries | undefined): boolean => (fs?.n ?? 0) >= FIVE_HANDS;

/** 开一局（不是作废重发）：上一赛已满 5 局就清零开新赛；每次都重拍参赛者快照 */
export function fiveBegin(fs: FiveSeries | undefined, seats: (FiveSeat | null)[]): FiveSeries {
  const f: FiveSeries = fs && !fiveDone(fs) ? fs : { n: 0, rows: [] };
  f.cur = seats.map((x) => (x ? { id: fiveId(x), name: x.name, bot: x.bot } : null));
  for (const x of seats) if (x) { const r = f.rows.find((y) => y.id === fiveId(x)); if (r) r.name = x.name; }
  return f;
}

/** 一局打完记分。gid 相同或本赛已满就不记（迟到、重放都挡住）。返回有没有记 */
export function fiveRecord(f: FiveSeries, gid: string, hand: FiveHand, seats: (FiveSeat | null)[]): boolean {
  if (fiveDone(f) || (gid && f.gid === gid)) return false;
  const cur = f.cur ?? seats.map((x) => (x ? { id: fiveId(x), name: x.name, bot: x.bot } : null));
  const got = new Set<string>();
  cur.forEach((who, s) => {
    if (!who || typeof hand.money[s] !== 'number') return;
    const { id } = who;
    let r = f.rows.find((y) => y.id === id);
    if (!r) { r = { id, name: who.name, bot: who.bot, sc: Array(f.n).fill(null), w: 0, st: 0 }; f.rows.push(r); }
    // 同一行同一局只记一次（同一个人不会坐两个座位，防御一下）
    if (got.has(id)) return;
    got.add(id);
    // 名字：座位上还是开局那个人才同步改名；换了人就保持开局时的名字，不把新人的名字写到前任头上
    const x = seats[s];
    r.name = x && fiveId(x) === id ? x.name : who.name;
    r.sc.push(hand.money[s]);
    if (hand.winner === s) r.w++;
  });
  for (const r of f.rows) if (!got.has(r.id)) r.sc.push(null);
  const wid = hand.winner === hand.dealer && hand.winner !== null ? (cur[hand.dealer]?.id ?? null) : null;
  if (wid) {
    f.chain = { id: wid, n: f.chain?.id === wid ? f.chain.n + 1 : 1 };
    const r = f.rows.find((y) => y.id === wid);
    if (r) r.st = Math.max(r.st, f.chain.n);
  } else f.chain = null; // 闲家胡、流局都断连庄
  f.n++;
  if (gid) f.gid = gid;
  f.cur = undefined;
  return true;
}

const sum = (a: (number | null)[]) => a.reduce<number>((t, x) => t + (x ?? 0), 0);

/** 逆转：赛内累计最低的负分 → 最终正分的回升幅度；没有由负转正是 0（-6,+2,0,+8,-1 → 9） */
export function comebackOf(sc: (number | null)[]): number {
  let run = 0, low = 0;
  for (const x of sc) { run += x ?? 0; low = Math.min(low, run); }
  return run > 0 && low < 0 ? run - low : 0;
}

/** 给前端：rows 只在结算页给；me 是自己的座位（观战 -1），按当前座位上的人认「我」 */
export function fiveView(f: FiveSeries | undefined, showRows: boolean, myId: string | null): FiveView {
  const n = f?.n ?? 0;
  if (!f || !showRows) return { count: n, done: n >= FIVE_HANDS, rows: [] };
  const rows = f.rows.map((r) => {
    const scores = Array.from({ length: n }, (_, i) => r.sc[i] ?? null);
    const real = scores.filter((x): x is number => x !== null);
    return {
      name: r.name, bot: r.bot, mine: myId !== null && r.id === myId, net: sum(scores), wins: r.w,
      best: real.length ? Math.max(...real) : 0, streak: r.st, comeback: comebackOf(scores), scores, rank: 0,
    };
  });
  rows.sort((a, b) => b.net - a.net); // 稳定排序：同分保持入局先后
  rows.forEach((r, i) => { r.rank = i > 0 && r.net === rows[i - 1].net ? rows[i - 1].rank : i + 1; });
  return { count: n, done: n >= FIVE_HANDS, rows };
}

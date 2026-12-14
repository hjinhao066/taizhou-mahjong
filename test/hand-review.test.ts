// 老大 12-13：结算页「关键一手 · 换一张打呢？」的记录规则（src/client/hand-review-core.ts，纯函数、不碰页面）。
// 只记：单人三电脑、本人亲手出的、服务器确认过的、当时合法舍牌里至少有一张不同牌种也有不同听口的那一手。
// 牌局数据都按服务器真实下发的 view 形状造；听口用真引擎的 discardWaits，不手写答案。
import { describe, expect, it } from 'vitest';
import { discardWaits } from '../src/engine/waits';
import { parseKinds } from '../src/engine/tiles';
import { HandReview, hasChoice, sameWaits } from '../src/client/hand-review-core';

const WHITE = 33;
const DE = 8; // 九万当得
const P = (n: number) => 18 + n - 1; // 筒
const S = (n: number) => 9 + n - 1; // 条
const ids = (s: string) => {
  const used = new Map<number, number>();
  return parseKinds(s).map((k) => { const i = used.get(k) ?? 0; used.set(k, i + 1); return k * 4 + i; });
};
/** 16 张版：123m 456m 789s 234p 2345s 听 2s 5s，多摸一张 9p：打 9p 听 2s/5s，打 2s 或 5s 听 9p 单钓 */
const H16 = ids('123m 456m 789s 234p 2345s 9p');
const NINE_P = P(9) * 4;

interface TurnOpts {
  me?: number; hand?: number[]; seq?: number; gid?: string; handNo?: number; code?: string; deKind?: number;
  legal?: number[]; discards?: number[][]; melds?: any[][]; flowers?: number[]; humans?: number[]; auto?: boolean; wilds?: boolean;
}
/** 轮到我出牌的一帧（我坐 me，其余三家默认电脑） */
function turn(o: TurnOpts = {}): any {
  const me = o.me ?? 0, hand = o.hand ?? H16;
  const humans = o.humans ?? [me];
  const seats = [0, 1, 2, 3].map((i) => ({ bot: !humans.includes(i), auto: i === me && !!o.auto, online: true, name: 'P' + i }));
  const players = [0, 1, 2, 3].map((s) => ({
    handCount: s === me ? hand.length : 16, hand: s === me ? hand.slice() : null,
    melds: o.melds?.[s] ?? [], flowers: s === me ? o.flowers ?? [] : [], discards: o.discards?.[s] ?? [],
  }));
  return {
    t: 'state', code: o.code ?? '61234', gid: o.gid ?? 'g1', handNo: o.handNo ?? 1, me, stage: 'playing', seats,
    game: {
      seq: o.seq ?? 10, phase: 'play', turn: me, deKind: o.deKind ?? DE, deTile: (o.deKind ?? DE) < 0 ? -1 : (o.deKind ?? DE) * 4 + 3, flowerKind: WHITE, wilds: o.wilds !== false,
      drawn: hand.at(-1)!, players, legal: { discard: o.legal ?? hand.slice(), hu: false, gangs: [], claim: null, responded: false },
      evs: [{ type: 'discard', seat: (me + 3) % 4, tile: 200, n: 7 }],
    },
  };
}
const marksOf = (v: any) => discardWaits(v.game.players[v.me].hand, v.game.legal.discard, v.game.deKind, v.game.flowerKind);
/** 服务器确认我打出 tile 之后的下一帧 */
function after(v: any, tile: number, o: { stage?: string; extraEv?: any[]; seqBump?: number } = {}): any {
  const w = structuredClone(v);
  const g = w.game, me = w.me, p = g.players[me];
  p.hand = p.hand.filter((x: number) => x !== tile); p.handCount = p.hand.length; p.discards.push(tile);
  const top = g.evs.at(-1)?.n ?? 0;
  g.evs = [...g.evs, { type: 'discard', seat: me, tile, n: top + 1 }, ...(o.extraEv ?? [])].slice(-6);
  g.seq += o.seqBump ?? 1; g.turn = (me + 1) % 4; g.legal = null; g.drawn = -1;
  if (o.stage) w.stage = o.stage;
  return w;
}
/** 这一局结束：结算帧（流局） */
function ended(v: any, over: Record<string, unknown> = {}): any {
  const w = structuredClone(v);
  w.stage = 'result'; w.game.phase = 'over'; w.game.result = { type: 'draw', winner: null };
  w.played = [0, 1, 2, 3].map((s) => ({ name: 'P' + s, bot: s !== w.me, moved: false, currentSeat: s }));
  w.playedMe = w.me;
  return Object.assign(w, over);
}
/** 走一遍真实流程：先收到这一帧，点出牌，再收到服务器确认 */
function play(r: HandReview, v: any, tile: number, marks = marksOf(v)) {
  r.state(v, false);
  const sent = r.send(v, tile, marks);
  const next = after(v, tile);
  r.state(next, false);
  return { sent, next };
}

describe('hasChoice / sameWaits', () => {
  const m = (e: [number, number[]][]) => new Map(e);
  it('真引擎：打 9p 听 2s 5s，打 2s 或 5s 听 9p，别的牌不听', () => {
    const marks = marksOf(turn());
    expect([...marks.keys()].sort((a, b) => a - b)).toEqual([S(2), S(5), P(9)]);
    expect(marks.get(P(9))).toEqual([S(2), S(5)]);
    expect(marks.get(S(2))).toEqual([P(9)]);
  });
  it('至少一个不同牌种、听口不同才算有选择', () => {
    expect(hasChoice(m([[1, [5, 6]], [2, [7]]]), 1)).toBe(true);
    expect(hasChoice(m([[1, [5, 6]], [2, [5, 6]]]), 1)).toBe(false); // 两种打法听口一模一样
    expect(hasChoice(m([[1, [5, 6]]]), 1)).toBe(false);              // 只有一种打法能听
    expect(hasChoice(m([[1, [5, 6]], [2, [7]]]), 3)).toBe(false);    // 实打的牌自己不听
    expect(hasChoice(m([]), 1)).toBe(false);
  });
  it('听口相同与顺序无关；缺的一方不算相同', () => {
    expect(sameWaits([1, 2], [2, 1])).toBe(true);
    expect(sameWaits([1, 2], [1, 3])).toBe(false);
    expect(sameWaits([1], [1, 2])).toBe(false);
    expect(sameWaits(undefined, [1])).toBe(false);
  });
});

describe('只有服务器确认后才记', () => {
  it('出牌那一刻不算；收到带本人这张牌的出牌事件才记，并按当时看到的牌算未见', () => {
    const r = new HandReview();
    const v = turn({ discards: [[], [], [], [13 * 4 + 3]] }); // 上家牌河里已有一张 5s
    r.state(v, false);
    expect(r.send(v, NINE_P, marksOf(v))).toBe(true);
    expect(r.peek()).toBeNull();
    r.state(after(v, NINE_P), false);
    const s = r.peek()!;
    expect(s).not.toBeNull();
    expect(s.tile).toBe(NINE_P);
    expect(s.actual).toBe(P(9));
    expect(s.hand).toEqual(H16);
    expect(s.drawn).toBe(NINE_P);
    expect(s.legal).toEqual(H16);
    const by = (k: number) => s.options.find((o) => o.kind === k)!;
    expect(by(P(9)).waits).toEqual([{ kind: S(2), left: 3 }, { kind: S(5), left: 2 }]);
    expect(by(P(9)).total).toBe(5);
    expect(by(S(2)).waits).toEqual([{ kind: P(9), left: 3 }]);
    expect(by(S(3)).waits).toEqual([]);          // 不听牌的合法舍牌也在，点开说「不听牌」
    expect(s.options.map((o) => o.kind)).toEqual([...new Set(H16.map((i) => i >> 2))].sort((a, b) => a - b)); // 每种牌一项
    expect(s.score).toBe(2 * 100 + 1 * 10 + 1);
  });
  it('未见只按当时看得到的牌：不含墙里的牌，也不因为之后的牌河变化', () => {
    const r = new HandReview();
    const v = turn();
    play(r, v, NINE_P);
    expect(r.peek()!.options.find((o) => o.kind === P(9))!.waits).toEqual([{ kind: S(2), left: 3 }, { kind: S(5), left: 3 }]);
  });
  it('没确认就没有：状态没变、服务器没发事件、别的牌被打出，都不记', () => {
    const r = new HandReview();
    const v = turn();
    r.state(v, false);
    r.send(v, NINE_P, marksOf(v));
    r.state(structuredClone(v), false);            // 同一帧再来一遍：还在等
    expect(r.peek()).toBeNull();
    const other = after(v, 0);                      // 服务器那边实际打的是 1m（比如超时代打）
    r.state(other, false);
    expect(r.peek()).toBeNull();
    r.state(after(v, NINE_P), false);               // 之后就算出现同一张，等待已经作废，不能补记
    expect(r.peek()).toBeNull();
  });
  it('被拒（err）、断线都作废待确认的那一手', () => {
    for (const drop of ['fail', 'lost'] as const) {
      const r = new HandReview();
      const v = turn();
      r.state(v, false);
      r.send(v, NINE_P, marksOf(v));
      r.fail();
      r.state(after(v, NINE_P), false);
      expect(r.peek(), drop).toBeNull();
    }
  });
  it('事件号不新于出牌前的不算（旧帧迟到）', () => {
    const r = new HandReview();
    const v = turn();
    r.state(v, false);
    r.send(v, NINE_P, marksOf(v));
    const stale = after(v, NINE_P);
    stale.game.evs = [{ type: 'discard', seat: 0, tile: NINE_P, n: 7 }]; // 编号没有前进
    r.state(stale, false);
    expect(r.peek()).toBeNull();
  });
  it('预打（铁打）和托管代打不记', () => {
    const r = new HandReview();
    const v = turn();
    r.state(v, false);
    expect(r.send(v, NINE_P, marksOf(v), true)).toBe(false);      // 预打
    r.state(after(v, NINE_P), false);
    expect(r.peek()).toBeNull();
    const a = turn({ auto: true, seq: 20 });
    r.state(a, false);
    expect(r.send(a, NINE_P, marksOf(a))).toBe(false);            // 已在托管
    const b = turn({ seq: 30 });
    r.state(b, false);
    expect(r.send(b, NINE_P, marksOf(b))).toBe(true);
    const confirm = after(b, NINE_P); confirm.seats[0].auto = true; // 确认那一帧已经进了托管：服务器代打的可能
    r.state(confirm, false);
    expect(r.peek()).toBeNull();
  });
  it('流局的那一手（我打出最后一张，同一帧就是结算）也能记', () => {
    const r = new HandReview();
    const v = turn();
    r.state(v, false);
    r.send(v, NINE_P, marksOf(v));
    r.state(ended(after(v, NINE_P, { extraEv: [{ type: 'liuju', n: 9 }] })), false);
    expect(r.peek()).not.toBeNull();
    expect(r.get(ended(after(v, NINE_P)), false)).not.toBeNull();
  });
});

describe('不是该记的就不记', () => {
  it('打了不听的牌、只有一种能听的打法、听口一样：不开记录', () => {
    const r = new HandReview();
    const v = turn();
    r.state(v, false);
    expect(r.send(v, 11 * 4 /* 3s，不听 */, marksOf(v))).toBe(false);
    expect(r.send(v, NINE_P, new Map([[P(9), [S(2), S(5)]]]))).toBe(false);
    expect(r.send(v, NINE_P, new Map([[P(9), [S(2)]], [S(2), [S(2)]]]))).toBe(false);
  });
  it('出的不是当时合法舍牌（叫吃不打、得不能打）、不在手里、不是我的回合：不记', () => {
    const r = new HandReview();
    const banned = turn({ legal: H16.filter((i) => i >> 2 !== P(9)) });  // 9p 被吃牌限制
    r.state(banned, false);
    expect(r.send(banned, NINE_P, marksOf(banned))).toBe(false);
    const notMine = turn(); notMine.game.turn = 1;
    r.state(notMine, false);
    expect(r.send(notMine, NINE_P, marksOf(turn()))).toBe(false);
    const v = turn();
    r.state(v, false);
    expect(r.send(v, 99 * 4, marksOf(v))).toBe(false);
  });
  it('叫吃不打：能打的牌里去掉被限制的那一种，替代选择也只在合法舍牌里', () => {
    const r = new HandReview();
    const legal = H16.filter((i) => i >> 2 !== S(5));
    const v = turn({ legal });
    play(r, v, NINE_P);
    const s = r.peek()!;
    expect(s.options.some((o) => o.kind === S(5))).toBe(false);
    expect(s.options.some((o) => o.kind === S(2))).toBe(true);
  });
  it('观战、没座位：什么都不记，并清掉之前的', () => {
    const r = new HandReview();
    const v = turn();
    play(r, v, NINE_P);
    expect(r.peek()).not.toBeNull();
    r.state(v, true);
    expect(r.peek()).toBeNull();
    const w = turn(); w.me = -1;
    r.state(w, false);
    expect(r.send(w, NINE_P, marksOf(v))).toBe(false);
  });
});

describe('单人三电脑；真人加入不串', () => {
  it('打牌时有第二个真人：这一局不记（即使之后他又走了）', () => {
    const r = new HandReview();
    const v = turn({ humans: [0, 2] });
    r.state(v, false);
    expect(r.send(v, NINE_P, marksOf(v))).toBe(false);
    const solo = turn({ seq: 12 });
    r.state(solo, false);
    expect(r.send(solo, NINE_P, marksOf(solo))).toBe(false); // 同一局已经被污染
  });
  it('待确认期间有真人加入：作废', () => {
    const r = new HandReview();
    const v = turn();
    r.state(v, false);
    r.send(v, NINE_P, marksOf(v));
    const n = after(v, NINE_P); n.seats[2].bot = false;
    r.state(n, false);
    expect(r.peek()).toBeNull();
  });
  it('结算时看 played：别的座位上打这局的人不是电脑就不显示', () => {
    const r = new HandReview();
    const v = turn();
    const { next } = play(r, v, NINE_P);
    expect(r.get(ended(next), false)).not.toBeNull();
    const human = ended(next); human.played[2].bot = false;
    expect(r.get(human, false)).toBeNull();
    const noPlayed = ended(next); delete noPlayed.played;
    expect(r.get(noPlayed, false)).toBeNull();
  });
  it('结算后有人顶替电脑入座不影响这局（played 记的是打这局的人）', () => {
    const r = new HandReview();
    const { next } = play(r, turn(), NINE_P);
    const e = ended(next);
    e.seats[2].bot = false; // 结算时真人坐进了原来电脑的位子
    expect(r.get(e, false)).not.toBeNull();
  });
});

describe('局、房间、座位边界', () => {
  it('换局清空：局号变、局 id（gid）变（作废重发）都算新局', () => {
    for (const diff of [{ handNo: 2 }, { gid: 'g2' }]) {
      const r = new HandReview();
      play(r, turn(), NINE_P);
      expect(r.peek()).not.toBeNull();
      r.state(turn({ seq: 1, ...diff }), false);
      expect(r.peek(), JSON.stringify(diff)).toBeNull();
    }
  });
  it('旧局的帧迟到：不会把旧局记录带到新局，也不会用旧局的确认', () => {
    const r = new HandReview();
    const a = turn();
    const { next } = play(r, a, NINE_P);
    const b = turn({ gid: 'g2', handNo: 2 });
    r.state(b, false);
    r.send(b, NINE_P, marksOf(b));
    r.state(after(a, NINE_P), false);            // 旧局那帧晚到：新局待确认作废
    r.state(after(b, NINE_P), false);            // 新局确认：此时身份已被旧帧切走，不能凭空记
    expect(r.get(ended(after(b, NINE_P)), false)).toBeNull();
    expect(r.get(ended(next), false)).toBeNull(); // 旧局结算：旧局记录早就清了
  });
  it('换房间（code 变）清空；结算显示也要 code 一致', () => {
    const r = new HandReview();
    const { next } = play(r, turn(), NINE_P);
    const e = ended(next);
    expect(r.get({ ...e, code: '99999' }, false)).toBeNull();
    r.state(turn({ code: '99999' }), false);
    expect(r.peek()).toBeNull();
  });
  it('打牌中换座位或换人（me 变了）清空', () => {
    const r = new HandReview();
    play(r, turn(), NINE_P);
    r.state(turn({ me: 2, seq: 30 }), false);
    expect(r.peek()).toBeNull();
  });
  it('结算时只给打这局的那个人看（playedMe 必须是记下的座位）', () => {
    const r = new HandReview();
    const { next } = play(r, turn(), NINE_P);
    expect(r.get(ended(next), false)).not.toBeNull();
    expect(r.get(ended(next, { playedMe: 2 }), false)).toBeNull();      // 座位上换了人
    expect(r.get(ended(next, { playedMe: -1 }), false)).toBeNull();
    expect(r.get(ended(next, { me: -1 }), true)).toBeNull();            // 观战
    const sw = ended(next, { me: 1 });                                   // 结算时换座：人没变，playedMe 仍是原座位
    expect(r.get(sw, false)).not.toBeNull();
  });
  it('结算前（还在打）不显示；没有结算结果不显示', () => {
    const r = new HandReview();
    const { next } = play(r, turn(), NINE_P);
    expect(r.get(next, false)).toBeNull();
    const e = ended(next); e.game.result = null;
    expect(r.get(e, false)).toBeNull();
  });
  it('reset（换房、离桌、重连失败）清空', () => {
    const r = new HandReview();
    const { next } = play(r, turn(), NINE_P);
    r.reset();
    expect(r.peek()).toBeNull();
    expect(r.get(ended(next), false)).toBeNull();
  });
});

describe('整手还原：13/16 张、赖子开关、花、同种多张、暗杠', () => {
  it('13 张版（14 张含摸牌）、无赖子（deKind -1）也照样算', () => {
    const hand = ids('123m 456m 789s 22p 34p 3z');
    const v = turn({ hand, deKind: -1, wilds: false });
    const marks = marksOf(v);
    expect(marks.get(29)).toEqual([P(2), P(5)]);
    expect(marks.get(P(2))).toEqual([29]);
    const r = new HandReview();
    r.state(v, false);
    expect(r.send(v, hand.at(-1)!, marks)).toBe(true);
    r.state(after(v, hand.at(-1)!), false);
    const s = r.peek()!;
    expect(s.deKind).toBe(-1);
    expect(s.wilds).toBe(false);
    expect(s.hand.length).toBe(14);
  });
  it('花、亮出的组（含自己的暗杠）和当时手牌一起还原，之后改动原数据也不影响', () => {
    const melds = [[{ type: 'agang', kind: 0, tiles: [0, 1, 2, 3], from: -1, claimed: -1 }, { type: 'peng', kind: 4, tiles: [16, 17, 18], from: 1, claimed: 18 }], [], [], []];
    const v = turn({ melds, flowers: [WHITE * 4, WHITE * 4 + 1] });
    const r = new HandReview();
    r.state(v, false);
    r.send(v, NINE_P, marksOf(v));
    const n = after(v, NINE_P);
    r.state(n, false);
    const s = r.peek()!;
    expect(s.melds.map((m) => m.type)).toEqual(['agang', 'peng']);
    expect(s.melds[0].tiles).toEqual([0, 1, 2, 3]);
    expect(s.flowers).toEqual([WHITE * 4, WHITE * 4 + 1]);
    v.game.players[0].hand.length = 0; v.game.players[0].melds[0].tiles.length = 0; v.game.players[0].flowers.length = 0;
    n.game.players[0].hand.length = 0;
    expect(s.hand).toEqual(H16);
    expect(s.melds[0].tiles).toEqual([0, 1, 2, 3]);
    expect(s.flowers.length).toBe(2);
  });
  it('同种多张：实打的是其中一张，选项按牌种只一项，tile 保留实打的那张', () => {
    const hand = ids('123m 456m 789s 234p 2345s 5s'); // 17 张，5s 两张；打 3s 听 3s，和打 5s、2s 的听口都不同
    const dup = hand.filter((i) => i >> 2 === S(5));
    expect(dup.length).toBe(2);
    const v = turn({ hand });
    const marks = marksOf(v);
    expect(marks.has(S(5))).toBe(true);
    const r = new HandReview();
    r.state(v, false);
    expect(r.send(v, dup[1], marks)).toBe(true);
    r.state(after(v, dup[1]), false);
    const s = r.peek()!;
    expect(s.tile).toBe(dup[1]);
    expect(s.actual).toBe(S(5));
    expect(s.options.filter((o) => o.kind === S(5)).length).toBe(1);
  });
});

describe('一局只留一份最有价值的', () => {
  it('分数更高才换；同分保留先出现的', () => {
    const r = new HandReview();
    play(r, turn({ seq: 10 }), NINE_P);
    const first = r.peek()!;
    expect(first.score).toBe(3 * 100 + 1 * 10 + 1); // 打 9p 共未见 6，换打 2s/5s 共未见 3；种数 2 对 1
    // 同一局里又一手：打 2s（听 9p，未见 3），对比打 9p（未见 6）：差同样是 3 张、1 种 → 同分
    const v2 = turn({ seq: 20 });
    const t2 = v2.game.players[0].hand.find((i: number) => i >> 2 === S(2))!;
    r.state(v2, false);
    expect(r.send(v2, t2, marksOf(v2))).toBe(true);
    r.state(after(v2, t2), false);
    expect(r.peek()!.score).toBe(first.score);
    expect(r.peek()!.tile).toBe(NINE_P);
    expect(r.peek()!.seq).toBe(10);
  });
  it('后来的分数更高会取代前面的', () => {
    const r = new HandReview();
    play(r, turn({ seq: 10 }), NINE_P);
    // 牌河里已经有两张 9p：打 9p 听 2s 5s（未见 6）对比打 2s 听 9p（只剩 1）
    const v2 = turn({ seq: 20, discards: [[], [], [], [P(9) * 4 + 1, P(9) * 4 + 2]] });
    r.state(v2, false);
    expect(r.send(v2, NINE_P, marksOf(v2))).toBe(true);
    r.state(after(v2, NINE_P), false);
    expect(r.peek()!.seq).toBe(20);
    expect(r.peek()!.score).toBe(5 * 100 + 1 * 10 + 1);
  });
});

describe('找虫 12-13：13 张版白板顶替时，听口未见张数数的是白板', () => {
  it('得是五条、白板当五条：听五条时数别人打出的白板，不数五条（五条都是得）', () => {
    const v = turn({ deKind: S(5), discards: [[], [WHITE * 4, WHITE * 4 + 1], [WHITE * 4 + 2], []] });
    v.game.whiteAs = S(5);
    // 只验「数几张」：听口按手造（打 9p 听 2s、5s；打 2s 听 9p），不让手里的得把听口搅乱
    const marks = new Map<number, number[]>([[P(9), [S(2), S(5)]], [S(2), [P(9)]]]);
    const r = new HandReview();
    play(r, v, NINE_P, marks);
    const s = r.peek()!;
    const w5 = s.options.find((o) => o.kind === P(9))!.waits.find((w) => w.kind === S(5))!;
    expect(w5.left).toBe(1); // 4 张白板，看见 3 张
  });
});

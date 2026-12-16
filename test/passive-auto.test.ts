// 被动托管（老大 12-14）：胡必须是本人点的。
// 自己点「托管」= 主动托管，电脑可以吃碰杠，在线能胡时交还本人；系统替你托管（出牌超时、掉线、离桌）= 被动托管，
// 电脑只出牌，自摸不胡、不吃不碰不杠（暗杠补杠也不杠），所有回应（吃碰杠胡、抢杠胡）一律过。
// 人一回来（取消托管、出手、重连）就把座位还给他，能胡时等他自己点。
import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMING } from '../src/engine/config';
import { legal, type Game } from '../src/engine/game';
import { kindOf, parseKinds } from '../src/engine/tiles';
import { Room, type RoomData } from '../src/server/room';
import { buildGame, fakeIO } from './helpers';

const T = DEFAULT_TIMING;
const P = ['p0', 'p1', 'p2', 'p3'];
const K = (s: string) => parseKinds(s)[0];

// 庄家起手就胡（天胡自摸）
const DEALER_WINS = ['123m 456m 789m 123s 456s 99p', '147m 258s 369p 1234z 1m 4s 7p', '258m 369s 147p 1234z 2m 5s 8p', '369m 147s 258p 1234z 3m 7s 2p'];
// A 听 6 条 / 9 条
const A_WAITS_9S = '123m 456m 789m 123p 55p 78s';
const C1 = '258m 36s 147p 1234z 2m 5s 8p 3p';
const D1 = '369m 147s 248p 1234z 6m 1s 8p';

function room() {
  const f = fakeIO(1);
  let saved: RoomData | null = null;
  f.io.persist = (d) => { saved = JSON.parse(JSON.stringify(d)); };
  const r = Room.create('70011', f.io);
  P.forEach((p, i) => r.connect(p, '玩家' + i));
  r.d.picked = [...P];
  r.handle(P[0], { t: 'start' });
  return { f, r, saved: () => saved! };
}
/** 换成指定牌：hands 按座位号给，gd 是这局谁先出（17 张） */
function rig(r: Room, gd: number, hands: string[], mutate?: (g: Game) => void, tail?: string) {
  r.d.game = buildGame({ dealer: gd, hands, de: '6z', rules: r.d.game?.rules, tail });
  mutate?.(r.d.game);
  (r as any).deadlineKey = ''; // 换了局面：按新局面重新排期限
  (r as any).afterAction();
}
/** 按 [座位, 牌] 摆，剩下的座位依次用 rest */
function lay(fixed: [number, string][], rest: string[]): string[] {
  const out: string[] = ['', '', '', ''];
  for (const [s, h] of fixed) out[s] = h;
  let i = 0;
  for (let s = 0; s < 4; s++) if (!out[s]) out[s] = rest[i++];
  return out;
}
/** s 家手里拿三张 kind 碰出去，剩一张在手里当刚摸的（能补杠） */
function pengOut(g: Game, s: number, kind: number) {
  const pl = g.p[s];
  const ids = pl.hand.filter((t) => kindOf(t) === kind).slice(0, 3);
  pl.hand = pl.hand.filter((t) => !ids.includes(t));
  pl.melds.push({ type: 'peng', kind, tiles: ids, from: (s + 1) % 4, claimed: ids[2] });
  g.drawn = pl.hand.find((t) => kindOf(t) === kind)!;
}

type Mode = 'timeout' | 'disconnect';
/** 让开局先出牌的那家进被动托管，返回他的座位 */
function goPassive(t: ReturnType<typeof room>, mode: Mode): number {
  const A = t.r.d.game!.turn;
  if (mode === 'timeout') {
    t.f.run(T.turnMs + 10);
    expect(t.r.d.seats[A]!.auto).toBe(true);
    expect(t.r.d.seats[A]!.autoBy).toBe('system');
  } else {
    t.r.disconnect(P[A]);
    expect(t.r.d.seats[A]!.online).toBe(false);
  }
  expect(t.r.d.stage).toBe('playing');
  return A;
}

for (const mode of ['timeout', 'disconnect'] as Mode[]) {
  describe(`被动托管（${mode === 'timeout' ? '出牌超时' : '掉线'}）：电脑只出牌、回应一律过`, () => {
    it('能自摸：不胡，打一张', () => {
      const t = room();
      const A = goPassive(t, mode);
      rig(t.r, A, [0, 1, 2, 3].map((s) => DEALER_WINS[(s - A + 4) % 4]));
      expect(t.r.d.game!.turn).toBe(A);
      t.f.run(T.offlineMs + 20);
      const g = t.r.d.game!;
      expect(t.r.d.stage).toBe('playing');
      expect(g.result).toBeNull();
      expect(g.p[A].discards).toHaveLength(1);
    });

    it('别人打的牌能胡：过', () => {
      const t = room();
      const A = goPassive(t, mode);
      const G = (A + 3) % 4;
      rig(t.r, G, lay([[G, '9s 147m 258m 369p 1234z 147s'], [A, A_WAITS_9S]], [C1, D1]));
      const nine = t.r.d.game!.p[G].hand.find((x) => kindOf(x) === K('9s'))!;
      expect(t.r.handle(P[G], { t: 'act', a: { type: 'discard', tile: nine } })).toBeNull();
      expect(t.r.d.game!.claims[A]?.hu).toBe(true);
      t.f.run(T.offlineMs + 20);
      const g = t.r.d.game!;
      expect(t.r.d.stage).toBe('playing');
      expect(g.result).toBeNull();
      expect(g.p[A].melds).toHaveLength(0);
      // 系统替他过的，不是他本人选的：不记过胡不胡，回来照常能胡别人打的牌（老大 12-14）
      expect(g.p[A].noHu).toBe(false);
      expect(g.p[A].noPeng).toEqual([]);
      expect(g.sysPass).toBeUndefined();
    });

    it('抢杠能胡：过，对方补杠成功', () => {
      const t = room();
      const A = goPassive(t, mode);
      const G = (A + 3) % 4;
      rig(t.r, G, lay([[G, '9999s 147m 258m 369p 1234z'], [A, A_WAITS_9S]], [C1, D1]), (g) => pengOut(g, G, K('9s')), '6p 9p'); // 杠后补的牌别是花（不然补花补满贯）
      expect(t.r.handle(P[G], { t: 'act', a: { type: 'gang', kind: K('9s') } })).toBeNull();
      expect(t.r.d.game!.phase).toBe('robkong');
      expect(t.r.d.game!.claims[A]?.hu).toBe(true);
      t.f.run(T.offlineMs + 20);
      const g = t.r.d.game!;
      expect(t.r.d.stage).toBe('playing');
      expect(g.result).toBeNull();
      expect(g.p[G].melds.find((m) => m.kind === K('9s'))?.type).toBe('bgang');
    });

    it('别人打的牌能碰、能吃、能明杠：过', () => {
      const t = room();
      const A = goPassive(t, mode);
      const G = (A + 3) % 4;
      rig(t.r, G, lay([[G, '5p 147m 258m 369p 1234z 147s'], [A, '123m 456m 789m 234p 555p 8s']], ['258m 369s 147p 1234z 2m 5s 8p', '369m 258s 147p 1234z 6m 1s 8p']));
      const five = t.r.d.game!.p[G].hand.find((x) => kindOf(x) === K('5p'))!;
      expect(t.r.handle(P[G], { t: 'act', a: { type: 'discard', tile: five } })).toBeNull();
      const opt = t.r.d.game!.claims[A]!;
      expect(opt.peng && opt.gang && opt.chi.length > 0).toBe(true);
      t.f.run(T.offlineMs + 20);
      const g = t.r.d.game!;
      expect(g.result).toBeNull();
      expect(g.p[A].melds).toHaveLength(0);
      expect(g.phase).toBe('play');
    });

    it('自己回合能暗杠、能补杠：都不杠，打一张', () => {
      const t = room();
      const A = goPassive(t, mode);
      rig(t.r, A, lay([[A, '5555p 9999s 123m 456m 789m']], ['147m 258m 369p 1234z 147s', C1, D1]), (g) => pengOut(g, A, K('9s')));
      const L = legal(t.r.d.game!, A);
      expect(L.gangs).toEqual(expect.arrayContaining([K('5p'), K('9s')]));
      t.f.run(T.offlineMs + 20);
      const g = t.r.d.game!;
      expect(t.r.d.stage).toBe('playing');
      expect(g.p[A].discards).toHaveLength(1);
      expect(g.p[A].melds.map((m) => m.type)).toEqual(['peng']);
    });
  });
}

describe('过胡不胡只罚本人选的「过」', () => {
  it('本人在线自己点「过」：照旧上锁，到下次摸牌前不能胡', () => {
    const t = room();
    const A = t.r.d.game!.turn, G = (A + 2) % 4; // 对家打，过完轮到上家摸，他还没摸牌，锁还在
    rig(t.r, G, lay([[G, '9s 147m 258m 369p 1234z 147s'], [A, A_WAITS_9S]], [C1, D1]));
    const nine = t.r.d.game!.p[G].hand.find((x) => kindOf(x) === K('9s'))!;
    expect(t.r.handle(P[G], { t: 'act', a: { type: 'discard', tile: nine } })).toBeNull();
    expect(t.r.d.game!.claims[A]?.hu).toBe(true);
    expect(t.r.handle(P[A], { t: 'act', a: { type: 'pass' } })).toBeNull();
    expect(t.r.d.game!.turn).toBe((A + 3) % 4);
    expect(t.r.d.game!.p[A].noHu).toBe(true);
  });
  it('客户端发来的 act 带不进 sysPass：只有服务器替被动托管过的才免锁', () => {
    const t = room();
    const A = t.r.d.game!.turn, G = (A + 2) % 4; // 对家打，过完轮到上家摸，他还没摸牌，锁还在
    rig(t.r, G, lay([[G, '9s 147m 258m 369p 1234z 147s'], [A, A_WAITS_9S]], [C1, D1]));
    const nine = t.r.d.game!.p[G].hand.find((x) => kindOf(x) === K('9s'))!;
    t.r.handle(P[G], { t: 'act', a: { type: 'discard', tile: nine } });
    expect(t.r.handle(P[A], { t: 'act', a: { type: 'pass', sysPass: true } as any })).toBeNull();
    expect(t.r.d.game!.turn).toBe((A + 3) % 4);
    expect(t.r.d.game!.p[A].noHu).toBe(true);
  });
  it('被动托管过掉一次胡，回来后他摸牌前上家又打他要的牌：照常能胡', () => {
    const t = room();
    const A = goPassive(t, 'disconnect');
    const G = (A + 2) % 4, U = (A + 3) % 4; // 对家先打 9 条，上家再打 9 条，中间他没摸牌
    rig(t.r, G, lay([[G, '9s 147m 258m 369p 1234z 147s'], [A, A_WAITS_9S], [U, '369m 147s 248p 1234z 6m 9s 8p']], [C1]));
    const g = t.r.d.game!;
    const nine = (s: number) => g.p[s].hand.find((x) => kindOf(x) === K('9s'))!;
    expect(t.r.handle(P[G], { t: 'act', a: { type: 'discard', tile: nine(G) } })).toBeNull();
    expect(g.claims[A]?.hu).toBe(true);
    t.f.run(T.offlineMs + 20); // 系统替他过
    expect(g.p[A].noHu).toBe(false);
    t.r.connect(P[A], '玩家' + A); // 回来了
    expect(g.turn).toBe(U);
    expect(t.r.handle(P[U], { t: 'act', a: { type: 'discard', tile: nine(U) } })).toBeNull();
    expect(g.claims[A]?.hu).toBe(true);
    expect(legal(g, A).claim?.hu).toBe(true);
    expect(t.r.handle(P[A], { t: 'act', a: { type: 'hu' } })).toBeNull();
    expect(t.r.d.game!.result!.winner).toBe(A);
  });
});

describe('主动托管遇到胡牌交给在线本人', () => {
  it('能自摸：停止托管，点胡才结算', () => {
    const t = room();
    const A = t.r.d.game!.turn;
    rig(t.r, A, [0, 1, 2, 3].map((s) => DEALER_WINS[(s - A + 4) % 4]));
    expect(t.r.handle(P[A], { t: 'auto' })).toBeNull();
    t.f.run(T.offlineMs + 20);
    expect(t.r.d.stage).toBe('playing');
    expect(t.r.d.seats[A]!.auto).toBe(false);
    expect((t.r.view(A) as any).game.legal.hu).toBe(true);
    expect(t.r.handle(P[A], { t: 'act', a: { type: 'hu' } })).toBeNull();
    expect(t.r.d.stage).toBe('result');
    expect(t.r.d.game!.result!.winner).toBe(A);
  });
  it('托管中等到别人打出可胡的牌，先归还操作，再等本人点胡', () => {
    const t = room(), G = t.r.d.game!.turn, A = (G + 1) % 4;
    rig(t.r, G, lay([[G, '9s 147m 258m 369p 1234z 147s'], [A, A_WAITS_9S]], [C1, D1]));
    t.r.handle(P[A], { t: 'auto' });
    expect(t.r.d.seats[A]!.autoBy).toBe('self');
    const tile = t.r.d.game!.p[G].hand.find(x => kindOf(x) === K('9s'))!;
    t.r.handle(P[G], { t: 'act', a: { type: 'discard', tile } });
    t.f.run(T.offlineMs + 20);
    expect(t.r.d.seats[A]!.auto).toBe(false);
    expect((t.r.view(A) as any).game.legal.claim.hu).toBe(true);
    expect(t.r.d.stage).toBe('playing');
    expect(t.r.handle(P[A], { t: 'act', a: { type: 'hu' } })).toBeNull();
    expect(t.r.d.game!.result!.winner).toBe(A);
  });
  it('被动托管中再点「托管」：改成主动', () => {
    const t = room();
    const A = goPassive(t, 'timeout');
    expect(t.r.handle(P[A], { t: 'auto' })).toBeNull();
    expect(t.r.d.seats[A]!.auto).toBe(true);
    expect(t.r.d.seats[A]!.autoBy).toBe('self');
  });
});

describe('人回来了：等他自己点胡', () => {
  it('超时托管后点「取消托管」：轮到他、能胡，服务器不替他动，legal 里有胡', () => {
    const t = room();
    const A = goPassive(t, 'timeout');
    rig(t.r, A, [0, 1, 2, 3].map((s) => DEALER_WINS[(s - A + 4) % 4]));
    expect(t.r.handle(P[A], { t: 'unauto' })).toBeNull();
    expect(t.r.d.seats[A]!.auto).toBe(false);
    expect(t.r.d.seats[A]!.autoBy).toBeUndefined();
    t.f.run(5000);
    expect(t.r.d.stage).toBe('playing');
    expect(t.r.d.game!.turn).toBe(A);
    expect((t.r.view(A) as any).game.legal.hu).toBe(true);
    expect(t.r.handle(P[A], { t: 'act', a: { type: 'hu' } })).toBeNull();
    expect(t.r.d.game!.result!.winner).toBe(A);
  });
  it('离桌（系统托管）后重连：座位还给他，能胡时不替他胡', () => {
    const t = room();
    const A = t.r.d.game!.turn;
    expect(t.r.handle(P[A], { t: 'leave' })).toBeNull();
    expect(t.r.d.seats[A]!.auto).toBe(true);
    expect(t.r.d.seats[A]!.autoBy).toBe('system');
    rig(t.r, A, [0, 1, 2, 3].map((s) => DEALER_WINS[(s - A + 4) % 4]));
    expect(t.r.connect(P[A], '')).toBeNull();
    expect(t.r.d.seats[A]!.auto).toBe(false);
    t.f.run(5000);
    expect(t.r.d.stage).toBe('playing');
    expect((t.r.view(A) as any).game.legal.hu).toBe(true);
    expect((t.r.view(A) as any).seats[A].auto).toBe(false);
  });
  it('掉线后重连：轮到他、能胡，服务器不替他动', () => {
    const t = room();
    const A = goPassive(t, 'disconnect');
    rig(t.r, A, [0, 1, 2, 3].map((s) => DEALER_WINS[(s - A + 4) % 4]));
    expect(t.r.connect(P[A], '')).toBeNull();
    t.f.run(5000);
    expect(t.r.d.stage).toBe('playing');
    expect((t.r.view(A) as any).game.legal.hu).toBe(true);
  });
});

describe('autoBy 经得起重连和存档恢复', () => {
  it('主动托管：掉线重连后还是 self，仍在托管', () => {
    const t = room();
    const A = t.r.d.game!.turn;
    t.r.handle(P[A], { t: 'auto' });
    t.r.disconnect(P[A]);
    t.r.connect(P[A], '');
    expect(t.r.d.seats[A]!.auto).toBe(true);
    expect(t.r.d.seats[A]!.autoBy).toBe('self');
  });
  it('存档恢复：self 和 system 都还原', () => {
    const t = room();
    const A = goPassive(t, 'timeout');
    const B = (A + 1) % 4;
    t.r.handle(P[B], { t: 'auto' });
    (t.r as any).persist(); // 存一次盘（局中暂停点、局首局尾都走这里）
    const data = JSON.parse(JSON.stringify(t.saved())) as RoomData;
    expect(data.seats[A]!.autoBy).toBe('system');
    expect(data.seats[B]!.autoBy).toBe('self');
    const r2 = new Room(fakeIO(2).io, data);
    expect(r2.d.seats[A]!.autoBy).toBe('system');
    expect(r2.d.seats[B]!.autoBy).toBe('self');
    expect(r2.d.seats[B]!.auto).toBe(true);
  });
});

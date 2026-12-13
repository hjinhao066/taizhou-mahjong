// 连庄数存进房间：结算时加扔弹、断线重连和 DO 重启后还在、战绩记最高连庄（RULES.md 5.6）
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../src/engine/config';
import { kindOf } from '../src/engine/tiles';
import { Room, type RoomData } from '../src/server/room';
import { buildGame, fakeIO, playHumans } from './helpers';

const P = ['p0', 'p1', 'p2', 'p3'];
// 庄家（东）起手就胡（天胡自摸）
const DEALER_WINS = ['123m 456m 789m 123s 456s 99p', '147m 258s 369p 1234z 1m 4s 7p', '258m 369s 147p 1234z 2m 5s 8p', '369m 147s 258p 1234z 3m 7s 2p'];
// 庄家打 9 条，南家单吊 9 条点炮胡
const SOUTH_WINS = ['147m 258s 369p 1234z 9s 147p', '123m 456m 789m 123p 456p 9s', '258m 369s 147p 1234z 2m 3s 5p', '369m 147s 258p 1234z 6m 1s 8p'];
/** 把东家起的牌转到 dealer 座位上 */
const rot = (hands: string[], dealer: number) => [0, 1, 2, 3].map((s) => hands[(s - dealer + 4) % 4]);

function room(seed = 1) {
  const f = fakeIO(seed);
  let saved: RoomData | null = null;
  const recs: any[] = [];
  f.io.persist = (d) => { saved = JSON.parse(JSON.stringify(d)); };
  f.io.record = (r) => { recs.push(...r); };
  const r = Room.create('70001', f.io);
  P.forEach((p, i) => r.connect(p, '玩家' + i));
  r.handle(P[0], { t: 'start' });
  return { f, r, recs, saved: () => saved! };
}
/** 开局后把这局换成指定牌（庄家不变） */
function rig(r: Room, hands: string[]) {
  const d = r.d.dealer;
  r.d.game = buildGame({ dealer: d, hands: rot(hands, d), de: '6z', rules: r.d.game?.rules });
}
function dealerZimo(r: Room) {
  rig(r, DEALER_WINS);
  expect(r.handle(P[r.d.dealer], { t: 'act', a: { type: 'hu' } })).toBeNull();
  expect(r.d.stage).toBe('result');
}
function southRon(r: Room) {
  const d = r.d.dealer;
  rig(r, SOUTH_WINS);
  const g = r.d.game!;
  const nine = g.p[d].hand.find((t) => kindOf(t) === 9 + 8)!;
  expect(r.handle(P[d], { t: 'act', a: { type: 'discard', tile: nine } })).toBeNull();
  const winner = (d + 1) % 4;
  expect(r.handle(P[winner], { t: 'act', a: { type: 'hu' } })).toBeNull();
  for (let s = 0; s < 4; s++) if (r.d.stage === 'playing' && s !== winner && s !== d) r.handle(P[s], { t: 'act', a: { type: 'pass' } });
  expect(r.d.stage).toBe('result');
  expect(r.d.game!.result!.winner).toBe(winner);
}
function next(t: ReturnType<typeof room>) {
  for (const p of P) t.r.handle(p, { t: 'next' });
  t.f.run(10);
  expect(t.r.d.stage).toBe('playing');
}

describe('房间里的连庄数', () => {
  it('新房间 n = 0、扔弹 0；庄家连胡 3 把 n = 3，桌上扔弹 15', () => {
    const t = room();
    expect((t.r.view(0) as any).streak).toBe(0);
    expect((t.r.view(0) as any).rengDan).toBe(0);
    for (let i = 1; i <= 3; i++) {
      dealerZimo(t.r);
      expect(t.r.d.streak).toBe(i);
      expect(t.r.d.dealer).toBe(0);
      next(t);
    }
    const v = t.r.view(2) as any;
    expect(v.streak).toBe(3);
    expect(v.rengDan).toBe(15);
    expect((t.r.view(-1) as any).rengDan).toBe(15); // 观战也看得到
  });

  it('RULES 例子：连庄 3 把后南家胡，每家付胡家的钱多 15，东家下庄 n 清零', () => {
    const t = room();
    for (let i = 0; i < 3; i++) { dealerZimo(t.r); next(t); }
    const before = t.r.d.seats.map((x) => x!.score);
    southRon(t.r);
    const res = t.r.d.game!.result! as any;
    expect(res.rengDan).toBe(15);
    const win = res.transfers.filter((x: any) => x.kind === 'win');
    expect(win.map((x: any) => x.from).sort()).toEqual([0, 2, 3]);
    for (const x of win) expect(x.rengDan).toBe(15);
    // 庄家付全额（÷10），西北付半额（÷20），再各加 15
    const pts = res.players[1].score.points;
    const full = Math.ceil(pts / 10), half = Math.ceil(pts / 20);
    expect(win.find((x: any) => x.from === 0).money).toBe(full + 15);
    expect(win.find((x: any) => x.from === 2).money).toBe(half + 15);
    expect(win.find((x: any) => x.from === 3).money).toBe(half + 15);
    expect(res.money.reduce((a: number, b: number) => a + b, 0)).toBe(0);
    // 累计分按加过扔弹的钱记
    t.r.d.seats.forEach((x, s) => expect(x!.score).toBe(before[s] + res.money[s]));
    expect(res.streak).toMatchObject({ before: 3, after: 0, broken: true });
    expect(t.r.d.streak).toBe(0);
    expect(t.r.d.dealer).toBe(1);
  });

  it('RULES 例子：连庄 3 把后庄家又胡，三家各付全额 + 15，然后 n = 4', () => {
    const t = room();
    for (let i = 0; i < 3; i++) { dealerZimo(t.r); next(t); }
    dealerZimo(t.r);
    const res = t.r.d.game!.result! as any;
    const pts = res.players[0].score.points;
    const full = Math.ceil(pts / 10);
    for (const s of [1, 2, 3]) expect(res.transfers.find((x: any) => x.kind === 'win' && x.from === s).money).toBe(Math.min(full, 40) === 40 && res.players[0].score.liezi ? 40 + 15 : full + 15);
    expect(t.r.d.streak).toBe(4);
    next(t);
    expect((t.r.view(0) as any).rengDan).toBe(20);
  });

  it('真打 80 局（含流局）：庄家胡 n+1，闲家胡或流局 n 清零，战报每局都记', () => {
    let draws = 0;
    const { r } = playHumans(80, 7);
    const h = r.d.history as any[];
    expect(h.length).toBeGreaterThan(40);
    let n = 0;
    for (const rec of h) {
      const dealerWon = rec.winner === rec.dealer;
      if (rec.winner === null) draws++;
      expect(rec.rengDan ?? 0).toBe(5 * n);
      n = dealerWon ? n + 1 : 0;
      expect(rec.streak).toBe(n);
    }
    expect(draws).toBeGreaterThan(0);
    expect(r.d.streak).toBe(n);
  });

  it('断线重连：n 还在，重连的人看到的是同一个连庄数', () => {
    const t = room();
    dealerZimo(t.r); next(t);
    dealerZimo(t.r); next(t);
    t.r.disconnect(P[0]);
    t.r.connect(P[0], '玩家0');
    expect(t.r.d.streak).toBe(2);
    expect((t.r.view(0) as any).streak).toBe(2);
  });

  it('DO 重启（打到一半、结算页）：从存档恢复后 n 还在，接着算扔弹', () => {
    const t = room();
    dealerZimo(t.r); next(t);
    dealerZimo(t.r);
    // 结算页重启
    const f2 = fakeIO(2);
    const r2 = new Room(f2.io, JSON.parse(JSON.stringify(t.saved())));
    expect(r2.d.streak).toBe(2);
    // 打到一半重启（存档在局首）：作废重发，n 不变
    next(t);
    const snap = JSON.parse(JSON.stringify(t.saved()));
    expect(snap.stage).toBe('playing');
    const r3 = new Room(fakeIO(3).io, snap);
    expect(r3.d.stage).toBe('playing');
    expect(r3.d.streak).toBe(2);
    expect((r3.view(0) as any).rengDan).toBe(10);
    dealerZimo(r3);
    expect((r3.d.game!.result as any).rengDan).toBe(10);
    expect(r3.d.streak).toBe(3);
  });

  it('旧存档没有连庄字段：按 0 算，不报错', () => {
    const t = room();
    dealerZimo(t.r);
    const old = JSON.parse(JSON.stringify(t.saved()));
    delete old.streak; delete old.streakPid; delete old.bestStreak;
    const r2 = new Room(fakeIO(4).io, old);
    expect((r2.view(0) as any).streak).toBe(0);
    expect((r2.view(0) as any).rengDan).toBe(0);
  });

  it('rengDanStep = 0：照样记连庄数，但钱一分不加', () => {
    const t = room();
    t.r.rules = { ...DEFAULT_RULES, rengDanStep: 0 };
    dealerZimo(t.r); next(t);
    dealerZimo(t.r); next(t);
    rig(t.r, DEALER_WINS);
    const r = t.r.d.game!;
    expect(t.r.handle(P[0], { t: 'act', a: { type: 'hu' } })).toBeNull();
    expect(r.result!.transfers.every((x: any) => !x.rengDan)).toBe(true);
    expect((r.result as any).rengDan).toBeUndefined();
    expect(t.r.d.streak).toBe(3);
    expect((t.r.view(0) as any).rengDan).toBe(0);
  });

  it('庄家座位换了人（结算页电脑被顶替、真人请走）：新庄家从 0 开始', () => {
    const t = room();
    dealerZimo(t.r); next(t);
    dealerZimo(t.r);
    expect(t.r.d.streak).toBe(2);
    t.r.d.seats[0] = { ...t.r.d.seats[0]!, pid: 'newcomer', name: '新人' };
    for (const p of ['newcomer', ...P.slice(1)]) t.r.handle(p, { t: 'next' });
    t.f.run(10);
    expect(t.r.d.stage).toBe('playing');
    expect(t.r.d.streak).toBe(0);
    expect((t.r.view(1) as any).rengDan).toBe(0);
  });
});

describe('战绩记最高连庄', () => {
  it('庄家胡的那条记录带连庄数，其他人是 0', () => {
    const t = room();
    for (let s = 0; s < 4; s++) t.r.d.seats[s]!.uid = 100 + s;
    dealerZimo(t.r); next(t);
    dealerZimo(t.r);
    const last = t.recs.slice(-4);
    expect(last.find((x) => x.uid === 100).streak).toBe(2);
    for (const x of last.filter((y) => y.uid !== 100)) expect(x.streak ?? 0).toBe(0);
    expect(t.r.d.bestStreak).toBe(2);
  });
});

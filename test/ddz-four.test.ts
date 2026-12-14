// 四人两副斗地主整条走通（老大 12-13 同意开四人）：手算的结算样例、叫分、抢地主、强制地主、房间、断线、观战、存档、战绩。
// 数值照 DDZ.md 第 2 节：108 张，每人 25，底牌 8，地主 33；炸弹 4、5 张不翻，6、7 张 ×2，8 张和天王炸 ×3；地主赢拿 3 份。
import { afterEach, describe, expect, it } from 'vitest';
import { fakeIO } from './helpers';
import { parseRanks, pickIds } from '../src/games/ddz/cards';
import { act, conserved, newGame, type DdzGame } from '../src/games/ddz/game';
import { FOUR, FOUR_ENABLED, rulesFor } from '../src/games/ddz/rules';
import { mulberry32 } from '../src/engine/tiles';
import { DdzRoom } from '../src/server/ddzRoom';
import type { PlayRecord } from '../src/server/accounts';

afterEach(() => { DdzRoom.allowFour = FOUR_ENABLED; });

/** 叫完地主后把四家手牌换成指定的点数串（从两副牌里依次取，不重复） */
function setHands(g: DdzGame, hands: string[]) {
  let pool = Array.from({ length: 108 }, (_, i) => i);
  g.hands = hands.map((h) => {
    const ids = pickIds(parseRanks(h.replace(/ /g, '')), pool)!;
    expect(ids, h).not.toBeNull();
    pool = pool.filter((x) => !ids.includes(x));
    return ids;
  });
}
const play = (g: DdzGame, s: number, h: string) => {
  const ids = pickIds(parseRanks(h.replace(/ /g, '')), g.hands[s])!;
  expect(act(g, s, { type: 'play', cards: ids }), `${s} 出 ${h}`).toBeNull();
};
const pass = (g: DdzGame, ...ss: number[]) => { for (const s of ss) expect(act(g, s, { type: 'pass' }), `${s} 不要`).toBeNull(); };
const bid = (g: DdzGame, ...vs: [number, number][]) => { for (const [s, v] of vs) expect(act(g, s, { type: 'bid', v }), `${s} 叫 ${v}`).toBeNull(); };

describe('四人两副：发牌和手算结算', () => {
  it('108 张：每人 25，底牌 8，地主拿完 33 张，牌数守恒', () => {
    const g = newGame(FOUR, 0, mulberry32(3));
    expect(g.hands.map((h) => h.length)).toEqual([25, 25, 25, 25]);
    expect(g.bottom.length).toBe(8);
    expect(new Set([...g.hands.flat(), ...g.bottom]).size).toBe(108);
    bid(g, [0, 0], [1, 2], [2, 0], [3, 0]);
    expect(g.landlord).toBe(1);
    expect(g.bidMult).toBe(2);
    expect(g.hands[1].length).toBe(33);
    expect(conserved(g)).toBe(true);
  });

  it('春天：叫 2 分，地主打 6 张炸弹（×2）后出完，三个农民一张没出（×2）→ 8 倍，地主 +24，农民各 −8', () => {
    const g = newGame(FOUR, 0, mulberry32(5));
    bid(g, [0, 2], [1, 0], [2, 0], [3, 0]);
    setHands(g, ['555555 3', '4 9', '8 9', '7 9']);
    play(g, 0, '555555');
    pass(g, 1, 2, 3);
    play(g, 0, '3');
    const r = g.result!;
    expect(r.spring).toBe(true);
    expect(r.mult).toBe(8);
    expect(r.money).toEqual([24, -8, -8, -8]);
  });

  it('4 张炸弹不翻倍：叫 3 分，地主打 7777，有农民出过牌 → 3 倍，地主 +9，农民各 −3', () => {
    const g = newGame(FOUR, 0, mulberry32(6));
    bid(g, [0, 3]);
    expect(g.landlord).toBe(0);
    setHands(g, ['3 7777 K', '4 Q', '6 J', '8 T']);
    play(g, 0, '3');
    play(g, 1, '4');
    pass(g, 2, 3);
    play(g, 0, '7777');
    pass(g, 1, 2, 3);
    play(g, 0, 'K');
    const r = g.result!;
    expect(r.bombs).toBe(1);
    expect(r.spring).toBe(false);
    expect(r.mult).toBe(3);
    expect(r.money).toEqual([9, -3, -3, -3]);
  });

  it('反春：地主只出了第一手，农民打天王炸（×3）后出完 → 1 × 3 × 2 = 6 倍，地主 −18，农民各 +6', () => {
    const g = newGame(FOUR, 0, mulberry32(7));
    bid(g, [0, 1], [1, 0], [2, 0], [3, 0]);
    setHands(g, ['3 4 5', '6 XXDD', '8 9', 'T J']);
    play(g, 0, '3');
    play(g, 1, 'XXDD');
    pass(g, 2, 3, 0);
    play(g, 1, '6');
    const r = g.result!;
    expect(r.landlordWon).toBe(false);
    expect(r.antiSpring).toBe(true);
    expect(r.mult).toBe(6);
    expect(r.money).toEqual([-18, 6, 6, 6]);
  });

  it('炸弹先比张数：5 张的 33333 压 4 张的 2222，8 张压 7 张；同张数比点数', () => {
    const g = newGame(FOUR, 0, mulberry32(8));
    bid(g, [0, 1], [1, 0], [2, 0], [3, 0]);
    setHands(g, ['2222 9', '33333 T', '4444444 J', '55555555 Q']);
    play(g, 0, '2222');
    play(g, 1, '33333');
    play(g, 2, '4444444');
    play(g, 3, '55555555');
    // 4 张、5 张不翻，7 张 ×2，8 张 ×3
    expect(g.bombX).toBe(6);
    expect(g.bombs).toBe(4);
  });

  it('三带一、四带二出不了：服务器拒绝，不改状态', () => {
    const g = newGame(FOUR, 0, mulberry32(9));
    bid(g, [0, 1], [1, 0], [2, 0], [3, 0]);
    setHands(g, ['5556 777789', '4', '8', '9']);
    const before = JSON.stringify(g);
    expect(act(g, 0, { type: 'play', cards: pickIds(parseRanks('5556'), g.hands[0])! })).toBe('badCombo');
    expect(act(g, 0, { type: 'play', cards: pickIds(parseRanks('777789'), g.hands[0])! })).toBe('badCombo');
    expect(JSON.stringify(g)).toBe(before);
  });
});

describe('四人两副：叫地主', () => {
  it('抢地主每抢一次 +1，叫的人不能再抢：0 叫、1 抢、2 抢、3 不抢 → 2 当地主，3 倍', () => {
    const g = newGame(rulesFor('four', { bidMode: 'rob' }), 0, mulberry32(10));
    bid(g, [0, 1], [1, 1], [2, 1], [3, 0]);
    expect(g.phase).toBe('play');
    expect(g.landlord).toBe(2);
    expect(g.bidMult).toBe(3);
  });
  it('对照经典：同样叫抢，叫的人还能最后抢一次，每抢 ×2', () => {
    const g = newGame(rulesFor('classic', { bidMode: 'rob' }), 0, mulberry32(10));
    bid(g, [0, 1], [1, 1], [2, 1]);
    expect(g.phase).toBe('bid');
    expect(g.turn).toBe(0);
    bid(g, [0, 0]);
    expect(g.landlord).toBe(2);
    expect(g.bidMult).toBe(4);
  });
  it('连着 3 副没人叫：第 3 副的首叫当地主，按 1 分，拿 33 张', () => {
    const g = newGame(FOUR, 0, mulberry32(11));
    for (let d = 0; d < 3; d++) {
      const f = g.first;
      bid(g, [f, 0], [(f + 1) % 4, 0], [(f + 2) % 4, 0], [(f + 3) % 4, 0]);
    }
    expect(g.phase).toBe('play');
    expect(g.landlord).toBe(2);
    expect(g.bidMult).toBe(1);
    expect(g.hands[2].length).toBe(33);
    expect(g.events.some((e) => e.type === 'forced')).toBe(true);
  });
});

/** 真人每次照提示打，一直打到出结果；atStep 每秒调一次 */
function playOut(r: DdzRoom, f: ReturnType<typeof fakeIO>, pids: string[], atStep?: (t: number) => void) {
  for (let t = 0; t < 3_600_000 && r.d.stage === 'playing'; t += 1000) {
    for (const p of pids) {
      const s = r.seatOf(p);
      if (s < 0 || !r.d.seats[s]!.online) continue;
      const v: any = r.view(s);
      if (v.g?.legal) {
        const L = v.g.legal;
        const a: any = v.g.phase === 'bid' ? { type: 'bid', v: L.bids.at(-1) } : L.canPass ? { type: 'pass' } : { type: 'play', cards: L.hints[0] };
        expect(r.handle(p, { t: 'act', a })).toBeNull();
      }
    }
    atStep?.(t);
    f.run(1000);
  }
}
const A = 'a-aaaaaaaaaaaaaaaa', B = 'b-bbbbbbbbbbbbbbbb', C = 'c-cccccccccccccccc', D = 'd-dddddddddddddddd', E = 'e-eeeeeeeeeeeeeeee';

describe('四人房间', () => {
  it('开关打开了：房主能在大厅选 4 人；服务器开关关着时照样拒绝', () => {
    expect(FOUR_ENABLED).toBe(true);
    expect(DdzRoom.allowFour).toBe(true);
    const r = DdzRoom.create('52001', fakeIO(1).io);
    r.connect(A, 'A');
    expect(r.handle(A, { t: 'mode', v: 'four' })).toBeNull();
    expect(r.d.mode).toBe('four');
    DdzRoom.allowFour = false;
    const r2 = DdzRoom.create('52002', fakeIO(2).io);
    r2.connect(A, 'A');
    expect(r2.handle(A, { t: 'mode', v: 'four' })).toBe('fourOff');
  });

  it('直接开四人房（game=ddz4）：一个真人 + 三个电脑打完，对账为 0，观战看不到手牌、结算全亮', () => {
    const f = fakeIO(21);
    const r = DdzRoom.create('52003', f.io, undefined, 'four');
    r.connect(A, 'A');
    expect(r.handle(A, { t: 'start' })).toBeNull();
    expect(r.d.seats.every(Boolean)).toBe(true);
    const w: any = r.view(-1);
    expect(w.seats.length).toBe(4);
    expect(w.g.hand).toBeNull();
    expect(w.g.counts).toEqual([25, 25, 25, 25]);
    expect(w.g.bottom).toBeNull();
    let sawBottom = false;
    playOut(r, f, [A], () => {
      const x: any = r.view(-1);
      if (x.g?.landlord >= 0 && !sawBottom) {
        sawBottom = true;
        expect(x.g.bottom.length).toBe(8);
        expect(x.g.hand).toBeNull();
      }
    });
    expect(sawBottom).toBe(true);
    expect(r.d.stage).toBe('result');
    const res = r.d.game!.result!;
    expect(res.money.reduce((a, b) => a + b, 0)).toBe(0);
    // 地主拿 3 份，农民各 1 份
    const L = r.d.game!.landlord;
    expect(Math.abs(res.money[L])).toBe(3 * Math.abs(res.money[(L + 1) % 4]));
    expect(r.d.seats.map((s) => s!.score)).toEqual(res.money);
    const w2: any = r.view(-1);
    expect(w2.g.result.hands.length).toBe(4);
    expect(conserved(r.d.game!)).toBe(true);
  });

  it('四个真人坐满，第五个人进来是满座（去观战），不会挤掉谁', () => {
    const f = fakeIO(22);
    const r = DdzRoom.create('52004', f.io, undefined, 'four');
    for (const p of [A, B, C, D]) expect(r.connect(p, p[0])).toBeNull();
    expect([A, B, C, D].map((p) => r.seatOf(p))).toEqual([0, 1, 2, 3]);
    r.handle(A, { t: 'start' });
    expect(r.connect(E, 'E')).toBe('full');
    expect(r.seatOf(E)).toBe(-1);
  });

  it('第 4 位真人掉线：电脑替打，回来接着打自己的牌；结算时 4 家都记分', () => {
    const f = fakeIO(23);
    const r = DdzRoom.create('52005', f.io, undefined, 'four');
    for (const p of [A, B, C, D]) r.connect(p, p[0]);
    r.handle(A, { t: 'start' });
    r.disconnect(D);
    let back = false;
    playOut(r, f, [A, B, C, D], (t) => {
      if (!back && t > 4000 && r.d.game?.phase === 'play' && r.d.game.events.some((e) => e.type === 'play' && e.seat === 3)) {
        const before = r.d.game.hands[3].length;
        expect(r.connect(D, 'D')).toBeNull();
        back = true;
        const v: any = r.view(3);
        expect(v.me).toBe(3);
        expect(v.g.hand.length).toBe(before);
        expect(r.d.seats[3]!.online).toBe(true);
      }
    });
    expect(back).toBe(true);
    expect(r.d.stage).toBe('result');
    expect(r.d.game!.result!.money.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('存档恢复：全员断开时的暂停点接着打（还是 4 家）；没有暂停点就作废重发 25 张', () => {
    const f = fakeIO(24);
    const r = DdzRoom.create('52006', f.io, undefined, 'four');
    r.connect(A, 'A');
    r.handle(A, { t: 'start' });
    f.run(5000);
    r.disconnect(A);
    f.run(3000);
    const saved = JSON.parse(JSON.stringify(r.d));
    const r2 = new DdzRoom(fakeIO(25).io, saved);
    expect(r2.n).toBe(4);
    if (saved.pauseSeq === saved.game.seq) {
      expect(r2.d.game!.seq).toBe(saved.game.seq);
      expect(r2.d.game!.hands).toEqual(saved.game.hands);
    }
    // 没有暂停点：作废重发，还是四人 25 张
    const bad = JSON.parse(JSON.stringify(r.d));
    bad.pauseSeq = -1;
    const r3 = new DdzRoom(fakeIO(26).io, bad);
    expect(r3.d.game!.rules.players).toBe(4);
    expect(r3.d.game!.hands.map((h) => h.length)).toEqual([25, 25, 25, 25]);
    expect(conserved(r3.d.game!)).toBe(true);
  });

  it('座位号 3 的互动（表情）在四人局有效，三人局无效', () => {
    const f = fakeIO(27);
    const r = DdzRoom.create('52007', f.io, undefined, 'four');
    r.connect(A, 'A');
    r.handle(A, { t: 'start' });
    expect(r.handle(A, { t: 'emote', e: 0, to: 3 })).toBeNull();
    const r3 = DdzRoom.create('52008', fakeIO(28).io);
    r3.connect(A, 'A');
    r3.handle(A, { t: 'start' });
    expect(r3.handle(A, { t: 'emote', e: 0, to: 3 })).toBe('noTarget');
  });

  it('战绩：四人局记成 4 人桌，同桌 3 人都记下', () => {
    const f = fakeIO(29);
    const recs: PlayRecord[] = [];
    f.io.record = (x) => recs.push(...x);
    const r = DdzRoom.create('52009', f.io, undefined, 'four');
    r.connect(A, 'A', { uid: 9, name: '老王' });
    r.handle(A, { t: 'start' });
    playOut(r, f, [A]);
    expect(recs.length).toBe(1);
    expect(recs[0].game).toBe('ddz');
    expect(recs[0].tiles).toBe(4);
    expect(recs[0].mates.length).toBe(3);
    expect(recs[0].net).toBe(r.d.game!.result!.money[r.seatOf(A)]);
  });

  it('三人局排队的人：房主换成 4 人后空出来的第 4 位让排队的人坐下', () => {
    const f = fakeIO(30);
    const r = DdzRoom.create('52010', f.io);
    for (const p of [A, B, C]) r.connect(p, p[0]);
    expect(r.connect(D, 'D')).toBe('full');
    r.enqueue(D, 'D');
    expect(r.handle(A, { t: 'mode', v: 'four' })).toBeNull();
    expect(r.seatOf(D)).toBe(3);
  });
});

describe('四人两副：33 张手牌时找牌和电脑的速度', () => {
  it('地主 33 张：自由出牌时的提示和电脑决定，最慢一次也在 50ms 内（DO 单线程，慢了全桌卡）', async () => {
    const { decide, hints } = await import('../src/games/ddz/bot');
    let worst = 0, worstFollow = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = newGame(FOUR, 0, mulberry32(seed));
      bid(g, [0, 3]);
      let t = performance.now();
      hints(g, 0); decide(g, 0);
      worst = Math.max(worst, performance.now() - t);
      // 跟牌：地主先出一手，下家找能压的
      const a = decide(g, 0);
      act(g, 0, a);
      if (g.phase === 'play' && g.turn === 1) {
        t = performance.now();
        hints(g, 1); decide(g, 1);
        worstFollow = Math.max(worstFollow, performance.now() - t);
      }
    }
    expect(worst, `自由出牌最慢 ${worst.toFixed(1)}ms`).toBeLessThan(50);
    expect(worstFollow, `跟牌最慢 ${worstFollow.toFixed(1)}ms`).toBeLessThan(50);
  });
});

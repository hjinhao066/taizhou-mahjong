import { confirmWin } from './helpers';
import { describe, expect, it } from 'vitest';
import { Room, cleanName, type RoomData, type RoomIO } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';
import { canHuWith, waitingOn } from '../src/engine/game';

/** 假环境：虚拟时钟，手动推进 */
function fakeIO(seed = 1) {
  let now = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  let id = 0;
  const sent: Record<string, any[]> = {};
  let persisted = 0;
  let saved: RoomData | null = null;
  const watchers = { n: 0 };
  const io: RoomIO = {
    send: (pid, msg) => { (sent[pid] ??= []).push(JSON.parse(msg)); },
    sendWatchers: (msg) => { (sent['@watch'] ??= []).push(JSON.parse(msg)); },
    watchers: () => watchers.n,
    setTimer: (ms, cb) => { const t = { at: now + ms, cb, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    persist: (d) => { persisted++; saved = JSON.parse(JSON.stringify(d)); },
    now: () => now,
    rnd: mulberry32(seed),
  };
  const run = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      now = t.at;
      t.cb();
    }
    now = end;
  };
  return { io, run, sent, watchers, last: (pid: string) => sent[pid]?.[sent[pid].length - 1], persisted: () => persisted, saved: () => saved!, pending: () => timers.length };
}

describe('房间', () => {
  it('一个真人 + 3 个电脑：真人不动也能托管打完一局，分数累计且合计为 0', () => {
    const f = fakeIO();
    const r = Room.create('12345', f.io);
    expect(r.connect('p1', '老大')).toBeNull();
    r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
    for (let i = 0; i < 3; i++) expect(r.handle('p1', { t: 'addBot' })).toBeNull();
    expect(r.handle('p1', { t: 'start' })).toBeNull();
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    f.run(60 * 60 * 1000);
    expect(r.d.stage).toBe('result');
    expect(r.d.handNo).toBe(1);
    const sum = r.d.seats.reduce((a, s) => a + s!.score, 0);
    expect(sum).toBe(0);
    expect(r.d.seats[0]!.auto).toBe(true); // 超时两次进托管
    // 下一局
    r.handle('p1', { t: 'next' });
    expect(r.d.stage).toBe('playing');
    expect(r.d.handNo).toBe(2);
  });

  it('4 个真人；别人的手牌看不到；断线后托管，重连回原座位', () => {
    const f = fakeIO(7);
    const r = Room.create('22222', f.io);
    for (const p of ['a', 'b', 'c', 'd']) expect(r.connect(p, p)).toBeNull();
    expect(r.connect('e', 'e')).toBe('full');
    r.handle('a', { t: 'start' });
    const v = f.last('a');
    expect(v.game.players[0].hand.length).toBeGreaterThan(0);
    expect(v.game.players[1].hand).toBeNull();
    r.disconnect('b');
    expect(r.d.seats[1]!.online).toBe(false);
    r.connect('b', 'b');
    expect(r.seatOf('b')).toBe(1);
    expect(r.d.seats[1]!.online).toBe(true);
  });

  it('没有真人在线就暂停，不空转', () => {
    const f = fakeIO(3);
    const r = Room.create('33333', f.io);
    r.connect('p1', 'x');
    for (let i = 0; i < 3; i++) r.handle('p1', { t: 'addBot' });
    r.handle('p1', { t: 'start' });
    r.disconnect('p1');
    f.run(10_000);
    const seq = r.d.game!.seq;
    f.run(10 * 60 * 1000);
    expect(r.d.game!.seq).toBe(seq);
    expect(f.pending()).toBe(0);
  });

  it('局中从存档恢复：作废重发，局数不加', () => {
    const f = fakeIO(5);
    const r = Room.create('44444', f.io);
    r.connect('p1', 'x');
    for (let i = 0; i < 3; i++) r.handle('p1', { t: 'addBot' });
    r.handle('p1', { t: 'start' });
    const saved = f.saved();
    expect(saved.stage).toBe('playing');
    const f2 = fakeIO(9);
    const r2 = new Room(f2.io, saved);
    expect(r2.d.handNo).toBe(1);
    expect(r2.d.game!.phase).not.toBe('over');
  });

  it('局间新人顶替电脑；打牌中不能加减电脑', () => {
    const f = fakeIO(11);
    const r = Room.create('55555', f.io);
    r.connect('p1', 'x');
    for (let i = 0; i < 3; i++) r.handle('p1', { t: 'addBot' });
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    expect(r.handle('p1', { t: 'removeBot', seat: 1 })).toBe('notDuringHand');
    expect(r.connect('p2', 'y')).toBe('full');
    f.run(60 * 60 * 1000);
    expect(r.d.stage).toBe('result');
    expect(r.connect('p2', 'y')).toBeNull();
    expect(r.d.seats.filter((s) => s && !s.bot).length).toBe(2);
  });

  it('昵称清洗：去控制符、限长', () => {
    expect(cleanName('  老大‮\u0000 ')).toBe('老大');
    // 上限从 10 改成 16（老大 12-12 改名需求：1–16 个字）
    expect(cleanName('一二三四五六七八九十一二三四五六七八')).toBe('一二三四五六七八九十一二三四五六');
    expect(cleanName(123)).toBe('');
  });
});

describe('观战、快捷语、大模型 AI', () => {
  const setup = (seed = 21) => {
    const f = fakeIO(seed);
    const r = Room.create('66666', f.io);
    r.connect('p1', '老大');
    for (let i = 0; i < 3; i++) r.handle('p1', { t: 'addBot' });
    return { f, r };
  };
  it('观战看不到任何人的手牌，也拿不到可选动作', () => {
    const { f, r } = setup();
    f.watchers.n = 2;
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    const w = f.last('@watch');
    expect(w.me).toBe(-1);
    expect(w.watchers).toBe(2);
    expect(w.game.players.every((p: any) => p.hand === null)).toBe(true);
    expect(w.game.legal).toBeNull();
    expect(JSON.stringify(w)).not.toContain('"hand":[');
    f.run(60 * 60 * 1000);
    // 结算后电脑会说话（chat 消息），取最后一条牌局状态
    const end = f.sent['@watch'].filter((x: any) => x.t === 'state').at(-1);
    expect(end.stage).toBe('result');
    expect(end.game.result.players?.every((p: any) => p.hand.length === 0) ?? true).toBe(true);
  });
  it('快捷语 3 秒一次，发给全桌和观战', () => {
    const { f, r } = setup();
    f.watchers.n = 1;
    expect(r.handle('p1', { t: 'say', p: 0 })).toBeNull();
    expect(r.handle('p1', { t: 'say', p: 1 })).toBe('tooFast');
    f.run(3000);
    expect(r.handle('p1', { t: 'emote', e: 1, to: 2 })).toBeNull();
    expect(r.handle('p1', { t: 'say', p: 99 })).toBe('noPhrase');
    expect(f.sent['@watch'].some((m) => m.t === 'chat' && m.p === 0)).toBe(true);
  });
  it('付费模型要口令；口令错 5 次锁 10 分钟', () => {
    const { f, r } = setup();
    f.io.checkPasscode = (c) => c === 'right';
    f.io.models = () => [{ id: 'rule', label: '规则', paid: false, ready: true }, { id: 'haiku', label: 'Haiku', paid: true, ready: true }];
    expect(r.handle('p1', { t: 'setAI', seat: 1, model: 'haiku', persona: '稳健老手' })).toBe('needPass');
    for (let i = 0; i < 5; i++) expect(r.handle('p1', { t: 'unlock', code: 'x' })).toBe('badPass');
    expect(r.handle('p1', { t: 'unlock', code: 'right' })).toBe('passLocked');
    f.run(10 * 60 * 1000 + 1);
    expect(r.handle('p1', { t: 'unlock', code: 'right' })).toBeNull();
    expect(r.handle('p1', { t: 'setAI', seat: 1, model: 'haiku', persona: '稳健老手' })).toBeNull();
  });
  it('大模型回答不合法、报错、超时，都由规则机器人接手，牌局不卡', async () => {
    for (const mode of ['bad', 'error', 'hang', 'ok']) {
      const { f, r } = setup(31);
      f.io.checkPasscode = () => true;
      f.io.models = () => [{ id: 'rule', label: '规则', paid: false, ready: true }, { id: 'm', label: 'M', paid: true, ready: true }];
      let calls = 0;
      f.io.think = async (req) => {
        calls++;
        if (mode === 'error') throw new Error('401');
        if (mode === 'hang') return new Promise(() => {});
        const a = mode === 'bad' ? 999 : 0;
        return { reply: mode === 'bad' ? null : { a, why: '先打孤张', whyEn: 'drop isolated tile', say: -1 }, usage: { model: 'm', inTok: 100, outTok: 10, cost: 0.0001, ms: 5 } };
      };
      r.handle('p1', { t: 'unlock', code: 'x' });
      for (const s of [1, 2, 3]) expect(r.handle('p1', { t: 'setAI', seat: s, model: 'm', persona: '冷面高手' })).toBeNull();
      r.handle('p1', { t: 'start' });
      r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
      // 异步回答要让出事件循环
      for (let i = 0; i < 20000 && r.d.stage === 'playing'; i++) { f.run(200); confirmWin(r, 'p1'); for (let k = 0; k < 4; k++) await Promise.resolve(); }
      expect(r.d.stage, mode).toBe('result');
      expect(calls).toBeGreaterThan(0);
      const u = r.d.usage!.filter(Boolean);
      if (mode === 'ok') expect(u.some((x) => x!.calls > 0)).toBe(true);
      else expect(u.some((x) => x!.fallbacks > 0), mode).toBe(true);
    }
  }, 30000);

  it('开始时空位自动补电脑（性格不重复）；只有房主能开始；电脑出牌按房间速度（默认慢 ≥ 5 秒）', () => {
    const f = fakeIO(11);
    const r = Room.create('77777', f.io);
    r.connect('host', '老大');
    r.connect('g', '客人');
    expect(r.handle('g', { t: 'start' })).toBe('hostOnly');
    expect(r.handle('host', { t: 'start' })).toBeNull();
    expect(r.d.seats.filter((x) => x?.bot)).toHaveLength(2);
    const ps = r.d.seats.filter((x) => x?.bot).map((x) => x!.ai!.persona);
    expect(new Set(ps).size).toBe(2);
    expect(f.last('host').pace).toBe('slow');
    // 量电脑每次出牌离上一个事件多久：轮到电脑出牌（play 阶段）至少 5 秒
    const g = r.d.game!;
    const gaps: number[] = [];
    let seen = g.events.at(-1)?.n ?? 0, lastAt = 0;
    for (let k = 1; k <= 6000 && r.d.stage === 'playing'; k++) {
      f.run(100);
      for (const e of g.events.filter((x) => (x.n ?? 0) > seen)) {
        if (e.type === 'discard' && r.d.seats[e.seat]!.bot) gaps.push(k * 100 - lastAt);
        lastAt = k * 100;
      }
      seen = g.events.at(-1)?.n ?? seen;
    }
    expect(gaps.length).toBeGreaterThan(0);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4900);
    // 改成快：电脑 1.5 秒内出牌
    expect(r.handle('g', { t: 'pace', v: 'fast' })).toBe('hostOnly');
    expect(r.handle('host', { t: 'pace', v: 'fast' })).toBeNull();
    expect(r.d.pace).toBe('fast');
  });

  it('听牌：view 里每家一个听牌标记，和「差一张能胡」自己算的一致；结束后清空', () => {
    const f = fakeIO(3);
    const r = Room.create('33333', f.io);
    r.connect('p1', '老大');
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    let seen = 0, checked = 0;
    for (let step = 0; step < 4000 && r.d.stage === 'playing'; step++) {
      f.run(100);
      const g = r.d.game!;
      const v = f.last('p1');
      if (!v?.game?.tenpai || g.phase !== 'play') continue;
      expect(v.game.tenpai).toHaveLength(4);
      for (let s2 = 0; s2 < 4; s2++) {
        if (g.p[s2].hand.length % 3 !== 1) continue;
        let t = false;
        for (let k = 0; k < 34 && !t; k++) if (k !== g.flowerKind && canHuWith(g, s2, k)) t = true;
        expect(v.game.tenpai[s2]).toBe(t);
        checked++;
        if (t) seen++;
      }
    }
    expect(checked).toBeGreaterThan(50);
    expect(seen).toBeGreaterThan(0);
  });


  it('超时一次就托管（电脑替你打，别人不干等）；点「我自己打」收回并重新给满时间', () => {
    const f = fakeIO(5);
    const r = Room.create('44444', f.io);
    r.connect('p1', '老大'); r.connect('p2', '客人'); // 单人局不再自动托管（老大 12-12），这条是两个真人的规则
    r.handle('p1', { t: 'start' });
    // 东家先出：等满 35 秒自动打一张，并进托管
    f.run(34_000);
    expect(r.d.seats[0]!.auto).toBe(false);
    f.run(1_500);
    expect(r.d.seats[0]!.auto).toBe(true);
    expect(r.handle('p1', { t: 'unauto' })).toBeNull();
    expect(r.d.seats[0]!.auto).toBe(false);
    // 没在托管时发「我自己打」什么都不改
    const key = (r as any).deadlineKey;
    expect(r.handle('p1', { t: 'unauto' })).toBeNull();
    expect((r as any).deadlineKey).toBe(key);
    expect(r.d.seats[0]!.timeouts).toBe(0);
  });

  it('六万一筒双碰加花是20，南位明杠西加花是40。观众明细不含暗杠', () => {
    const f = fakeIO(11);
    const r = Room.create('55555', f.io);
    r.connect('p1', 'Tester');
    r.handle('p1', { t: 'start' });
    const g = r.d.game!;
    const south = (g.dealer + 1) % 4, west = (g.dealer + 2) % 4;
    const meld = (type: 'peng' | 'mgang' | 'agang', kind: number) => ({
      type, kind, tiles: Array.from({length:type === 'peng' ? 3 : 4}, (_, i) => kind * 4 + i),
      from: type === 'agang' ? -1 : g.dealer, claimed: type === 'agang' ? -1 : kind * 4,
    });
    g.p[west].melds = [meld('peng',5), meld('peng',18), meld('agang',31)];
    g.p[west].flowers = [132];
    g.p[south].melds = [meld('mgang',29)];
    g.p[south].flowers = [133];
    const v = r.view(-1).game!;
    expect(v.pub[west]).toBe(20);
    expect(v.pub[south]).toBe(40);
    expect(v.pubDetails[west]).toMatchObject({ hu:10, fan:1, raw:20, points:20, items:[
      {k:'meld:peng',t:5,hu:2}, {k:'meld:peng',t:18,hu:4}, {k:'flower',hu:4,fan:1}
    ] });
    expect(v.pubDetails[south]).toMatchObject({hu:20, fan:1, raw:40, points:40});
    g.p[west].flowers = [];
    expect(r.view(-1).game!.pubDetails[west]).toMatchObject({hu:6, fan:0, raw:6, points:10});
    g.p[west].melds = [meld('agang',31)];
    expect(r.view(-1).game!.pubDetails[west]).toBeNull();
  });

  it('明面牌点只算亮出的碰杠和花：暗杠不算、吃不算', () => {
    const f = fakeIO(11);
    const r = Room.create('55555', f.io);
    r.connect('p1', '老大');
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    let saw = 0;
    for (let step = 0; step < 6000 && r.d.stage === 'playing'; step++) {
      f.run(100);
      const g = r.d.game!;
      const v = f.last('p1');
      if (!v?.game?.pub || g.phase === 'over') continue;
      for (let s2 = 0; s2 < 4; s2++) {
        const open = g.p[s2].melds.filter((m) => m.type !== 'agang' && m.type !== 'chi').length + g.p[s2].flowers.length;
        if (open - g.p[s2].flowers.length === 0) expect(v.game.pub[s2]).toBe(0);
        if (v.game.pub[s2] > 0) saw++;
      }
    }
    expect(saw).toBeGreaterThan(0);
  });


  it('吃碰超时：只跟电脑打就一直等你选；跟真人打倒计时到了默认过、不进托管', () => {
    // 先找一个会轮到真人决定吃碰的种子：真人每次出牌都秒打（只看吃碰那一步）
    const findClaim = (seed: number, twoHumans: boolean) => {
      const f = fakeIO(seed);
      const r = Room.create('6666' + seed, f.io);
      r.connect('p1', '老大');
      r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
      if (twoHumans) r.connect('p2', '老二');
      r.handle('p1', { t: 'start' });
      for (let step = 0; step < 3000 && r.d.stage === 'playing'; step++) {
        const g = r.d.game!;
        const w = waitingOn(g);
        if (g.phase === 'play') {
          for (const [pid, seat] of [['p1', 0], ['p2', 1]] as const) {
            if (w.includes(seat) && r.d.seats[seat] && !r.d.seats[seat]!.bot) { const L = (r.view(seat) as any).game.legal; if (L?.discard?.length) r.handle(pid, { t: 'act', a: { type: 'discard', tile: L.discard[L.discard.length - 1] } }); }
          }
        } else if (w.includes(0)) return { f, r };
        f.run(100);
      }
      return null;
    };
    let solo = null;
    for (let seed = 1; seed < 40 && !solo; seed++) solo = findClaim(seed, false);
    expect(solo).not.toBeNull();
    const seq = solo!.r.d.game!.seq;
    solo!.f.run(9 * 60 * 1000); // 等 9 分钟也不替你过（满 10 分钟这局作废，见 autoplay.test）
    expect(solo!.r.d.game!.seq).toBe(seq);
    expect(waitingOn(solo!.r.d.game!)).toContain(0);
    expect((solo!.r.view(0) as any).game.deadline).toBe(0);
    // Durable Object 睡过去、从存档重建：这一手接着打，不作废重发
    const saved = JSON.parse(JSON.stringify(solo!.f.saved()));
    const r2 = new Room(solo!.f.io, saved);
    expect(r2.d.game!.seq).toBe(seq);
    expect(r2.d.handNo).toBe(solo!.r.d.handNo);
    // 载入后 worker 会把暂停点清掉再调 resume()：还在等吃碰就重新存上（观战进出唤醒也不丢）
    r2.d.pauseSeq = -1;
    r2.resume();
    expect(r2.d.pauseSeq).toBe(seq);
    // 选了「过」以后又有定时器在走：暂停点作废，重启不会倒回去
    r2.handle('p1', { t: 'act', a: { type: 'pass' } });
    // 旧暂停点作废（单人局下一步若又是等你出牌，会存成新的那一步，老大 12-12）
    expect(r2.d.pauseSeq).not.toBe(seq);

    let duo = null;
    for (let seed = 1; seed < 60 && !duo; seed++) duo = findClaim(seed, true);
    expect(duo).not.toBeNull();
    const g = duo!.r.d.game!;
    const before = g.seq;
    expect((duo!.r.view(0) as any).game.deadline).toBeGreaterThan(25_000);
    duo!.f.run(31_000);
    expect(duo!.r.d.game!.seq !== before || !waitingOn(duo!.r.d.game!).includes(0)).toBe(true);
    expect(duo!.r.d.seats[0]!.auto).toBe(false);
  });

});

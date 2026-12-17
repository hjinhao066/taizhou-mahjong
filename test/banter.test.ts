import { confirmWin } from './helpers';
// 电脑主动说话（src/server/banter.ts + room.ts）：每人每局 2–3 句、全桌限流、真人慢了被催、观战看得到
import { describe, expect, it } from 'vitest';
import { Room, type RoomIO } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';
import { waitingOn } from '../src/engine/game';
import { Banter, GAP_MIN_MS, LINES, PERSONA_TALK } from '../src/server/banter';
import { PHRASES, PHRASES_EN, QUICK_COUNT } from '../src/engine/chat';
import { PERSONAS } from '../src/server/ai/catalog';

function fakeIO(seed = 1) {
  let now = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  let id = 0;
  const log: { to: string; at: number; m: any }[] = [];
  const io: RoomIO = {
    send: (pid, msg) => { log.push({ to: pid, at: now, m: JSON.parse(msg) }); },
    sendWatchers: (msg) => { log.push({ to: '@watch', at: now, m: JSON.parse(msg) }); },
    watchers: () => 1,
    setTimer: (ms, cb) => { const t = { at: now + ms, cb, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    persist: () => {},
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
  return { io, run, log, now: () => now };
}

const talk = (log: { to: string; at: number; m: any }[], to = 'p1') => log.filter((x) => x.to === to && (x.m.t === 'chat' || x.m.t === 'emote' || x.m.t === 'memory'));

describe('电脑主动说话', () => {
  it('每个电脑每局说 2–3 句（快捷语、表情、复盘记忆气泡都算），连打 6 局', () => {
    let sawMemory = false;
    for (const seed of [3, 7, 11]) {
      const f = fakeIO(seed);
      const r = Room.create(String(40000 + seed), f.io);
      r.connect('p1', '老大');
      r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
      r.handle('p1', { t: 'start' });
      r.handle('p1', { t: 'auto' }); // 单人局不再自动托管，改成真的点「托管」（老大 12-12） // 真人托管，让牌局自己往下走
      for (let hand = 0; hand < 2; hand++) {
        const from = f.log.length;
        for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) { f.run(1000); confirmWin(r, 'p1'); }
        expect(r.d.stage).toBe('result');
        f.run(60_000); // 结算页把排队的话说完
        const said = [0, 0, 0, 0];
        const handTalk = talk(f.log.slice(from));
        for (const x of handTalk) said[x.m.seat]++;
        const ids = handTalk.filter(x => x.m.t === 'chat').map(x => x.m.p);
        expect(new Set(ids).size).toBe(ids.length);
        const mem = handTalk.filter((x) => x.m.t === 'memory');
        if (mem.length) sawMemory = true;
        expect(mem.length, `seed ${seed} hand ${hand} memory`).toBeLessThanOrEqual(1); // 每局最多 1 条记忆气泡
        const gaps = handTalk.map((x) => x.at);
        for (let i = 1; i < gaps.length; i++) expect(gaps[i] - gaps[i - 1], `seed ${seed} hand ${hand} gap`).toBeGreaterThanOrEqual(GAP_MIN_MS); // 全桌间隔含记忆气泡
        for (const s of [1, 2, 3]) {
          expect(said[s], `seed ${seed} hand ${hand} seat ${s}`).toBeGreaterThanOrEqual(2);
          expect(said[s]).toBeLessThanOrEqual(3);
        }
        expect(said[0]).toBe(0); // 真人不会被代说
        r.handle('p1', { t: 'next' });
        r.handle('p1', { t: 'auto' }); // 单人局不再自动托管，改成真的点「托管」（老大 12-12）
      }
    }
    expect(sawMemory, '整个覆盖里至少出现过一次 memory').toBe(true);
  });

  it('全桌限流：电脑两句之间至少隔 6 秒，语音不叠', () => {
    const f = fakeIO(5);
    const r = Room.create('45555', f.io);
    r.connect('p1', '老大');
    r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管，改成真的点「托管」（老大 12-12）
    for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) { f.run(1000); confirmWin(r, 'p1'); }
    expect(r.d.stage).toBe('result');
    f.run(60_000);
    const at = talk(f.log).map((x) => x.at);
    expect(at.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(GAP_MIN_MS);
  });

  it('真人想太久（12–14 秒）会被电脑催，催的是「快点」那类', () => {
    const f = fakeIO(9);
    const r = Room.create('46666', f.io);
    r.connect('p1', '老大');
    r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
    r.handle('p1', { t: 'start' });
    const g = r.d.game!;
    expect(waitingOn(g)).toContain(0); // 庄家是真人，先出牌
    const hurry = () => talk(f.log).filter((x) => x.m.t === 'chat' && (LINES.hurry as readonly number[]).includes(x.m.p));
    f.run(11_000);
    expect(hurry().length).toBe(0);
    f.run(4_000);
    expect(hurry().length).toBe(1);
    // 一次等待只催一次
    f.run(15_000);
    expect(hurry().length).toBe(1);
  });

  it('观战的人能看到电脑说话；没有真人在线就不说', () => {
    const f = fakeIO(13);
    const r = Room.create('47777', f.io);
    r.connect('p1', '老大');
    r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管，改成真的点「托管」（老大 12-12）
    for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) f.run(1000);
    f.run(60_000);
    expect(talk(f.log, '@watch').length).toBe(talk(f.log).length);
    r.handle('p1', { t: 'next' });
    r.disconnect('p1');
    const n = f.log.length;
    f.run(10 * 60_000);
    expect(talk(f.log.slice(n), '@watch').length).toBe(0);
  });

  it('句子表：每个性格都有设置，引用的句子编号都存在，中英文句数一致', () => {
    expect(PHRASES.length).toBe(PHRASES_EN.length);
    for (const p of PERSONAS) expect(PERSONA_TALK[p]).toBeTruthy();
    const all = [...Object.values(LINES).flat(), ...Object.values(PERSONA_TALK).flatMap((p) => Object.values(p.prefer).flat())];
    for (const i of all) expect(i).toBeLessThan(PHRASES.length);
  });

  it('结算页排队的话：那家电脑被真人顶掉了就作废，不替真人说', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) {
      const f = fakeIO(seed);
      const r = Room.create(String(48000 + seed), f.io);
      r.connect('p1', '老大');
      r.d.picked = ['p1']; // 固定坐东位：这条测的不是随机座位（老大 12-13 单人房随机座位）
      r.handle('p1', { t: 'start' });
      r.handle('p1', { t: 'auto' }); // 单人局不再自动托管，改成真的点「托管」（老大 12-12）
      for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) f.run(1000);
      r.connect('p2', '新人'); // 结算页进来，顶掉一个电脑
      const s2 = r.d.seats.findIndex((x) => x?.pid === 'p2');
      const n = f.log.length;
      f.run(60_000);
      expect(talk(f.log.slice(n)).filter((x) => x.m.seat === s2).length, `seed ${seed}`).toBe(0);
    }
  });
});


it('三句新接话只进入电脑池，按事件可选且中英文都能显示', () => {
  const bot = new Banter(() => .999);
  const picked = (['envyKong','zimoCheer','filler'] as const).map(cat => bot.pick(2, undefined, cat));
  expect(picked).toEqual([QUICK_COUNT, QUICK_COUNT + 1, QUICK_COUNT + 2]);
  for (const i of picked) {
    expect(PHRASES[i]).toMatch(/[一-龥]/);
    expect(PHRASES_EN[i]).toMatch(/[a-z]/);
  }
});

it('48 桌实局开场有多种配音，前三巡不集体抱怨，同桌不复读', () => {
  const lines = new Set<number>();
  const complaints: number[] = [], repeats: number[] = [];
  for (let seed = 1; seed <= 48; seed++) {
    const f = fakeIO(seed);
    const r = Room.create(String(61000 + seed), f.io);
    r.connect('p1', 'Guest');
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' });
    for (let t = 0; t < 60 && r.d.stage === 'playing' && r.d.game!.p.every(p => p.discards.length <= 3); t++) f.run(250);
    if (r.d.stage !== 'playing') continue;
    const ids: number[] = talk(f.log).filter(x => x.m.t === 'chat').map(x => x.m.p);
    if (ids.some(p => p === 2 || p === 15)) complaints.push(seed);
    if (new Set(ids).size !== ids.length) repeats.push(seed);
    for (const p of ids) if ([3, 5, 7, 11, 12, 21, 24].includes(p)) lines.add(p);
  }
  expect(complaints).toEqual([]);
  expect(repeats).toEqual([]);
  expect(lines.size).toBeGreaterThanOrEqual(5);
});

it('两人排同一句只留一份，过期没说过的能重排', () => {
  const b = new Banter(() => 0);
  b.newHand([null, '', '', '']);
  b.enqueue({ seat: 1, kind: 'say', p: 12 }, 0, 100);
  b.enqueue({ seat: 2, kind: 'say', p: 12 }, 0, 100);
  expect(b.queue).toHaveLength(1);
  expect(b.next(101)).toBeNull();
  b.enqueue({ seat: 3, kind: 'say', p: 12 }, 102, 200);
  expect(b.next(102)).toMatchObject({ seat: 3, p: 12 });
});

it('同桌连打避开最近三句开场白，即使随机数不变也能轮换；没有新句子就停', () => {
  const b = new Banter(() => 0);
  const last: number[] = [];
  for (let round = 0; round < 10; round++) {
    b.newHand([null, '冷面高手', '激进赌徒', '稳健老手']);
    const p = b.pick(1, '冷面高手', 'opening');
    expect(LINES.opening).toContain(p);
    expect(last.slice(-3)).not.toContain(p);
    last.push(p);
    b.spoke(round * 10000, { seat: 1, kind: 'say', p, opening: true });
    b.enqueue({ seat: 2, kind: 'say', p }, 0, Infinity);
    expect(b.queue).toHaveLength(0);
  }
  for (const p of LINES.hurry) b.spoke(120000, { seat: 2, kind: 'say', p });
  const p = b.pick(3, '稳健老手', 'hurry');
  b.enqueue({ seat: 3, kind: 'say', p }, 0, Infinity);
  expect(b.queue).toHaveLength(0);
});

it('真人仍能手动发送两句抱怨', () => {
  const f = fakeIO(5);
  const r = Room.create('61888', f.io);
  r.connect('p1', 'Guest');
  r.handle('p1', { t: 'start' });
  for (const p of [2, 15]) {
    expect(r.handle('p1', { t: 'say', p })).toBeNull();
    expect(talk(f.log).at(-1)?.m).toMatchObject({ t: 'chat', p });
    f.run(4000);
  }
});

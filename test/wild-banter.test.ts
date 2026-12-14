// 老大 12-14「赖子梗」：快捷语 p25–p27（老大只要 3 句），电脑开局按手里的赖子说一句（src/server/banter.ts wildOpening + room.ts startHand）。
import { describe, expect, it } from 'vitest';
import { Room, type RoomIO } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';
import { newGame } from '../src/engine/game';
import { DEFAULT_RULES } from '../src/engine/config';
import { buildGame } from './helpers';
import { WILD_MANY, WILD_NONE, WILD_NONE_P, WILD_OPEN_MAX, WILD_TING, wildOpening } from '../src/server/banter';
import { MEMORY_FIRST, PHRASES, PHRASES_EN, QUICK_IDS, VOICED_COUNT, isQuick } from '../src/engine/chat';

const WILD_IDS = [25, 26, 27];
const BOTS = [false, true, true, true];
const always = () => 0, never = () => 0.999;

/** 得是 5 筒。东家真人（庄）；南家 3 个赖子；西家起手听 6z；北家 0 个赖子、没听 */
const table = () => buildGame({
  de: '5p',
  hands: [
    '123456789m 123p 789s 11z',
    '555p 123456z 9s 147s 258m',
    '123m 456m 789m 123s 789p 6z',
    '13579m 2468s 1379p 234z',
  ],
});

describe('句子', () => {
  it('p25–p27 中英文按稿子，都有配音编号、都在快捷语菜单里，记忆句编号挪到 28 起', () => {
    expect(PHRASES.slice(25)).toEqual(['我靠，怎么一个赖子都没有！', '不好意思，赖子全跑我这儿来了～', '起手就听牌，不好意思啦！']);
    expect(PHRASES_EN.slice(25)).toEqual(['Seriously? Not a single wild!', 'Sorry, all the wilds came running to me~', 'Ready to win off the deal. Sorry, not sorry!']);
    expect(VOICED_COUNT).toBe(28);
    expect(MEMORY_FIRST).toBe(28);
    for (const p of WILD_IDS) { expect(QUICK_IDS).toContain(p); expect(isQuick(p)).toBe(true); }
    for (const p of [22, 23, 24, 28, -1, 1.5]) expect(isQuick(p), String(p)).toBe(false); // 电脑接话、记忆句、乱编号都不能从菜单发
    expect([WILD_NONE, WILD_MANY, WILD_TING]).toEqual([25, 26, 27]);
  });
});

describe('电脑开局赖子梗 wildOpening', () => {
  it('赖子数和句子对应：听牌说 p27，3 个赖子说 p26，0 个赖子说 p25；最多两句、按听牌 > 多赖子 > 没赖子排', () => {
    expect(wildOpening(table(), BOTS, always)).toEqual([{ seat: 2, p: 27 }, { seat: 1, p: 26 }]);
    expect(wildOpening(table(), [false, true, false, true], always)).toEqual([{ seat: 1, p: 26 }, { seat: 3, p: 25 }]);
    expect(wildOpening(table(), [false, true, false, true], () => 0.99)).toEqual([{ seat: 1, p: 26 }]); // 没赖子要掷概率，0.99 不说
    expect(wildOpening(table(), [false, false, false, true], () => WILD_NONE_P - 0.001)).toEqual([{ seat: 3, p: 25 }]);
    expect(wildOpening(table(), [false, false, false, true], () => WILD_NONE_P)).toEqual([]);
  });
  it('1～2 个赖子、没听牌的不说；真人不会被代说', () => {
    const g = buildGame({ de: '5p', hands: ['123456789m 123p 789s 11z', '55p 1234z 9s 147s 258m 69p', '13579m 2468s 1379p 234z', '13579m 2468s 1379p 234z'] });
    expect(wildOpening(g, [false, true, false, false], always)).toEqual([]);
    expect(wildOpening(table(), [false, false, false, false], always)).toEqual([]);
  });
  it('庄家是电脑、起手打一张就听：也说 p29', () => {
    const g = buildGame({ dealer: 1, de: '5p', hands: ['13579m 2468s 1379p 234z', '123456789m 123p 789s 1z 2z', '13579m 2468s 1379p 234z', '1379m 2468s 1379p 2346z'] });
    expect(wildOpening(g, BOTS, never)).toEqual([{ seat: 1, p: WILD_TING }]);
  });
  it('无赖子版（没有得）一句都不说，哪怕手牌听了', () => {
    const rules = { ...DEFAULT_RULES, wilds: false };
    for (let seed = 1; seed <= 300; seed++) {
      const g = newGame(seed % 4, mulberry32(seed), rules);
      expect(g.deKind).toBe(-1);
      expect(wildOpening(g, BOTS, always), `seed ${seed}`).toEqual([]);
    }
  });
  it('真随机发牌 800 局：每局最多两句、每个电脑最多一句，平均每局不到 0.6 句，三种都出现过', () => {
    let total = 0;
    const seen = new Set<number>();
    for (let seed = 1; seed <= 800; seed++) {
      const g = newGame(seed % 4, mulberry32(seed));
      if (g.phase === 'over') continue;
      const out = wildOpening(g, BOTS, mulberry32(seed * 7 + 1));
      expect(out.length, `seed ${seed}`).toBeLessThanOrEqual(WILD_OPEN_MAX);
      expect(new Set(out.map((x) => x.seat)).size).toBe(out.length);
      for (const x of out) { expect(BOTS[x.seat]).toBe(true); expect(WILD_IDS).toContain(x.p); seen.add(x.p); }
      total += out.length;
    }
    expect(total / 800).toBeLessThan(0.6);
    expect(total / 800).toBeGreaterThan(0.05);
    for (const p of [WILD_NONE, WILD_TING]) expect(seen, `p${p}`).toContain(p);
  });
});

function fakeIO(seed: number) {
  let now = 0, id = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  const log: { to: string; at: number; m: any }[] = [];
  const io: RoomIO = {
    send: (pid, msg) => { log.push({ to: pid, at: now, m: JSON.parse(msg) }); },
    sendWatchers: () => {}, watchers: () => 0,
    setTimer: (ms, cb) => { const t = { at: now + ms, cb, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    persist: () => {}, now: () => now, rnd: mulberry32(seed),
  };
  const run = (ms: number) => {
    const end = now + ms;
    for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = t.at; t.cb(); }
    now = end;
  };
  return { io, run, log };
}

describe('房间里接上了', () => {
  const opening = (wilds: boolean) => {
    let hands = 0, lines = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const f = fakeIO(seed);
      const r = Room.create(String(47000 + seed), f.io);
      r.connect('p1', '老大');
      if (!wilds) r.handle('p1', { t: 'wilds', v: false });
      r.handle('p1', { t: 'start' });
      f.run(20_000); // 开局 20 秒里（真人不动，电脑也不会替他打）
      const said = f.log.filter((x) => x.to === 'p1' && x.m.t === 'chat' && WILD_IDS.includes(x.m.p));
      expect(said.length, `seed ${seed}`).toBeLessThanOrEqual(WILD_OPEN_MAX);
      expect(new Set(said.map((x) => x.m.seat)).size).toBe(said.length);
      for (const x of said) expect(r.d.seats[x.m.seat]!.bot).toBe(true);
      hands++; lines += said.length;
    }
    return lines / hands;
  };
  it('有赖子的局：开局会有电脑说赖子梗，每局最多两句、每人最多一句', () => {
    expect(opening(true)).toBeGreaterThan(0);
  });
  it('无赖子的局：一句都不说', () => {
    expect(opening(false)).toBe(0);
  });
  it('真人能从菜单发 p25–p27；p22–p24（电脑接话）和记忆编号照旧不让发', () => {
    const f = fakeIO(3);
    const r = Room.create('47999', f.io);
    r.connect('p1', '老大');
    r.handle('p1', { t: 'start' });
    expect(r.handle('p1', { t: 'say', p: 27 })).toBeNull();
    f.run(4000);
    expect(r.handle('p1', { t: 'say', p: 23 })).toBe('noPhrase');
    expect(r.handle('p1', { t: 'say', p: 28 })).toBe('noPhrase');
  });
});

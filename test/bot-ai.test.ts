// 规则电脑升级（12-12）：算牌、留番牌、做一色、防守、公平红线、性能
import { describe, expect, it } from 'vitest';
import { act, isTenpai, legal, newGame, waitingOn, type Game } from '../src/engine/game';
import { buildView, decide, think, styleOf, valueKinds, PERSONA_STYLE, AI_PARAMS } from '../src/engine/ai';
import { need, needPungs, ukeire } from '../src/engine/ai-eval';
import { canHuCounts } from '../src/engine/hu';
import { DEFAULT_RULES, rulesFor } from '../src/engine/config';
import { GREEN, KINDS, RED, WHITE, kindOf, mulberry32, parseKinds, shuffle } from '../src/engine/tiles';

const PERSONAS = Object.keys(PERSONA_STYLE);

/** 把一家的手牌换成指定的 kind（牌号从这种牌的 4 张里挑没用过的） */
function ids(kinds: number[], used = new Set<number>()): number[] {
  return kinds.map((k) => {
    for (let i = 0; i < 4; i++) { const id = k * 4 + i; if (!used.has(id)) { used.add(id); return id; } }
    throw new Error('5th ' + k);
  });
}
/** 一个干净的局面：庄家 0，seat 0 轮到出牌，得默认八万 */
function table(hands: string[], opts: { de?: number; wallLeft?: number; discards?: string[] } = {}): Game {
  const g = newGame(0, mulberry32(1));
  const used = new Set<number>();
  g.deKind = opts.de ?? 7; // 默认得是八万，下面的手牌都不带八万
  g.flowerKind = g.deKind === WHITE ? RED : WHITE;
  g.deTile = ids([g.deKind], used)[0];
  g.p.forEach((p, s) => { p.hand = ids(parseKinds(hands[s] ?? ''), used); p.melds = []; p.flowers = []; p.discards = []; p.chiBan = -1; p.noHu = false; p.noPeng = []; });
  (opts.discards ?? []).forEach((d, s) => { g.p[s].discards = ids(parseKinds(d), used); });
  const rest: number[] = [];
  for (let id = 0; id < 136; id++) if (!used.has(id)) rest.push(id);
  g.wall = rest.slice(0, DEFAULT_RULES.reserveTiles + (opts.wallLeft ?? 80));
  g.phase = 'play'; g.turn = 0; g.firstTurn = false; g.drawn = g.p[0].hand.at(-1)!; g.discard = null;
  return g;
}
const discardKind = (g: Game, persona?: string) => {
  const a = decide(g, 0, persona)!;
  expect(a.type).toBe('discard');
  return kindOf((a as { tile: number }).tile);
};

describe('差几张（向听）算得对', () => {
  // 随机拼一副胡牌，再去掉一张（必听）或换掉一张，和引擎的 canHuCounts 对账
  function randomWin(rnd: () => number, m: number): number[] {
    const out: number[] = [];
    const c = new Array(KINDS).fill(0);
    const add = (k: number) => { out.push(k); c[k]++; };
    const ok = (k: number, n: number) => k >= 0 && k < KINDS && c[k] + n <= 4;
    for (let i = 0; i < m; i++) {
      for (;;) {
        if (rnd() < 0.5) { const k = Math.floor(rnd() * KINDS); if (ok(k, 3)) { add(k); add(k); add(k); break; } }
        else { const s = Math.floor(rnd() * 3), r = Math.floor(rnd() * 7), k = s * 9 + r; if (ok(k, 1) && ok(k + 1, 1) && ok(k + 2, 1)) { add(k); add(k + 1); add(k + 2); break; } }
      }
    }
    for (;;) { const k = Math.floor(rnd() * KINDS); if (ok(k, 2)) { add(k); add(k); break; } }
    return out;
  }
  const counts = (ks: number[]) => { const c = new Array(KINDS).fill(0); for (const k of ks) c[k]++; return c; };
  const tenpaiBrute = (c: number[], W: number) => { for (let k = 0; k < KINDS; k++) { if (c[k] >= 4) continue; c[k]++; const ok = canHuCounts(c, W); c[k]--; if (ok) return true; } return false; };

  it('胡牌 = 差 0 张；听牌 = 差 1 张（16 张、13 张，带得）', { timeout: 60000 }, () => {
    const rnd = mulberry32(7);
    let tenp = 0, notTenp = 0;
    for (let i = 0; i < 3000; i++) {
      const m = i % 2 ? 5 : 4;
      const win = randomWin(rnd, m);
      // 随机把 0–3 张换成得
      const W = Math.floor(rnd() * 4);
      const ks = shuffle(win.slice(), rnd);
      const rest = ks.slice(W);
      expect(need(counts(rest), W, m)).toBe(0);
      // 去掉一张：一定听
      const drop = rest.slice(1);
      expect(need(counts(drop), W, m)).toBe(1);
      // 再换一张随机牌：need===1 当且仅当真的听
      const swapped = drop.slice();
      swapped[0] = Math.floor(rnd() * KINDS);
      const c = counts(swapped);
      if (c.some((x) => x > 4)) continue;
      const t = tenpaiBrute(c, W);
      expect(need(c, W, m) === 1).toBe(t);
      if (t) tenp++; else notTenp++;
    }
    expect(tenp).toBeGreaterThan(100);
    expect(notTenp).toBeGreaterThan(100);
  });

  it('一色打法手里牌少时，不沾边的牌也算进张（挖虫 12-12 #1）', () => {
    // 只剩 9m + 3 张得、还差 1 组：摸什么都能胡（同门、字牌都行）
    const c = new Array(KINDS).fill(0);
    c[8] = 1;
    const unseen = new Array(KINDS).fill(4);
    expect(ukeire(c, 3, 1, 'mix', 0, unseen, 7, WHITE)).toBeGreaterThan(50);
  });

  it('碰碰胡的差几张只认刻子', () => {
    expect(needPungs(counts(parseKinds('111m 222m 333m 444p 55p 66p')), 0, 5)).toBe(1);
    expect(needPungs(counts(parseKinds('123m 222m 333m 444p 55p 66p')), 0, 5)).toBeGreaterThan(1);
    expect(need(counts(parseKinds('123m 222m 333m 444p 55p 66p')), 0, 5)).toBe(1);
  });
});

describe('出牌：按差几张和进张挑', () => {
  it('拆搭子之前先打孤张', () => {
    // 4 组 + 68s 搭子 + 孤张 9m 2p 北
    const g = table(['123m 456m 789p 234s 68s 9m 2p 4z']);
    const k = discardKind(g);
    expect(['9m', '2p', '4z'].map((x) => parseKinds(x)[0])).toContain(k);
  });
  it('听牌的手不会把自己打散', () => {
    const g = table(['123m 456m 789p 234s 678s 5p 3z']);
    // 17 张：5 组 + 5p + 西 → 打掉一张就是单钓听牌，任何一张都行，但不能拆组
    const k = discardKind(g);
    expect([parseKinds('5p')[0], parseKinds('3z')[0]]).toContain(k);
  });
});

describe('番牌：捏中、发、门风，别家的风早打', () => {
  it('前几巡：中单张留着，先打别家的风（西）', () => {
    // seat 0 是庄家，门风是东。西不是自家风，没番
    const g = table(['123m 456m 789p 234s 68s 5z 3z 1p']);
    expect(discardKind(g)).toBe(parseKinds('3z')[0]);
  });
  it('前几巡：中单张比孤张数牌更值得留', () => {
    const g = table(['123m 456m 789p 234s 68s 5z 1p 9m']);
    expect(discardKind(g)).not.toBe(RED);
  });
  it('门风单张也留；别家门风不留', () => {
    // 东（自家门风）和北（别家）都是单张
    const g = table(['123m 456m 789p 234s 68s 1z 4z 1p']);
    expect(discardKind(g)).toBe(parseKinds('4z')[0]);
  });
  it('有人打中、手里有一对中：碰', () => {
    const g = table(['123m 456m 789p 2s 55z 13s 47p 9s', '1m 2m 5z']);
    g.p[0].hand.pop(); // 16 张，等别人打
    g.phase = 'play'; g.turn = 1; g.drawn = g.p[1].hand[2];
    expect(act(g, 1, { type: 'discard', tile: g.p[1].hand.find((t) => kindOf(t) === RED)! })).toBeNull();
    expect(g.phase).toBe('claim');
    expect(decide(g, 0)).toEqual({ type: 'peng' });
  });
  it('白板是花：番牌里没有白板；得是白板时红中当花，番牌里也没有红中', () => {
    const g = table(['123m 456m 789p 234s 68s 5z 3z 1p']);
    const v = buildView(g, 0);
    expect(valueKinds(v)).not.toContain(WHITE);
    expect(valueKinds(v)).toContain(RED);
    const g2 = table(['123m 456m 789p 234s 68s 6z 3z 1p'], { de: WHITE });
    const v2 = buildView(g2, 0);
    expect(v2.flowerKind).toBe(RED);
    expect(valueKinds(v2)).toEqual([GREEN, parseKinds('1z')[0]]);
  });
  it('得不打：手里有得（白板当得）也绝不打出去', () => {
    const g = table(['123m 456m 789p 234s 68s 7z 3z 1p'], { de: WHITE });
    for (let i = 0; i < 5; i++) expect(discardKind(g)).not.toBe(WHITE);
    const g2 = table(['123m 456m 789p 234s 68s 1m 3z 1p'], { de: 0 }); // 得是一万
    expect(discardKind(g2)).not.toBe(0);
  });
});

describe('做大：一色、碰碰胡；人设只是偏好', () => {
  it('一门偏多又有字牌：往混一色走，先打别门', () => {
    // 条子 11 张 + 中发对子，别门 3 张散牌
    const g = table(['12345678s 99s 3s 55z 66z 2m 8p']);
    const t = think(buildView(g, 0), styleOf('激进赌徒'));
    expect(t.big).toBe(true);
    const k = kindOf((t.action as { tile: number }).tile);
    expect([parseKinds('2m')[0], parseKinds('8p')[0]]).toContain(k);
  });
  it('牌型散、离听近：求胡', () => {
    const g = table(['123m 456m 789p 234s 68s 9m 2p 4z']);
    expect(think(buildView(g, 0), styleOf('稳健老手')).big).toBe(false);
  });
  it('别人听了：往求胡收', () => {
    const hand = '12345678s 99s 3s 55z 66z 2m 8p';
    const g = table([hand, '123m 456m 789m 123s 456s 9s']);
    const before = think(buildView(g, 0), styleOf('话痨阿姨')).big;
    expect(isTenpai(g, 1)).toBe(true);
    const g2 = table([hand]);
    const noOne = think(buildView(g2, 0), styleOf('话痨阿姨')).big;
    // 有人听：做大的分数低一截（同一手牌，至少不会比没人听更想做大）
    expect(Number(before)).toBeLessThanOrEqual(Number(noOne));
  });
  it('赌一把大的只由本局公开的骰子决定，同一局同一家每次一样', () => {
    const g = table(['123m 456m 789p 234s 68s 9m 2p 4z']);
    const r1 = buildView(g, 0).roll, r2 = buildView(g, 0).roll;
    expect(r1).toBe(r2);
    expect(r1).toBeGreaterThanOrEqual(0);
    expect(r1).toBeLessThan(1);
  });
});

describe('防守：有人名牌标「听」，离听还远就打安全牌', () => {
  it('打听牌那家打过的牌（现物）', () => {
    const far = '1m 4m 7m 2s 5s 8s 1p 5p 9p 1z 2z 3z 6z 1s 7s 9m 4z';
    const g = table([far, '123m 456m 789m 123s 456s 9s'], { discards: ['', '5p'] });
    // 让 seat 0 的 5p 和听牌家河里的 5p 是同一种
    expect(isTenpai(g, 1)).toBe(true);
    const k = discardKind(g);
    expect(k).toBe(parseKinds('5p')[0]);
  });
  it('没人听：照常按牌效打，不会专挑现物', () => {
    const far = '1m 4m 7m 2s 5s 8s 1p 5p 9p 1z 2z 3z 6z 1s 7s 9m 4z';
    const g = table([far, '1m 4m 7m 2s 5s 8s 3p 6p 9p 1z 2z 3z 6z 1s 7s 9s'], { discards: ['', '5p'] });
    expect(isTenpai(g, 1)).toBe(false);
    expect(discardKind(g)).not.toBe(parseKinds('5p')[0]);
  });
});

describe('公平红线：只用公开信息', () => {
  /** 把别人暗手和牌墙里的牌（花除外）打乱重发，张数不变；自己的牌、河、亮牌都不动 */
  function reshuffleHidden(g: Game, seat: number, rnd: () => number): Game {
    const c: Game = structuredClone(g);
    const slots: { arr: number[]; i: number }[] = [];
    for (let s = 0; s < 4; s++) if (s !== seat) c.p[s].hand.forEach((_, i) => slots.push({ arr: c.p[s].hand, i }));
    c.wall.forEach((t, i) => { if (kindOf(t) !== c.flowerKind) slots.push({ arr: c.wall, i }); });
    const tiles = shuffle(slots.map((x) => x.arr[x.i]), rnd);
    slots.forEach((x, j) => { x.arr[x.i] = tiles[j]; });
    return c;
  }
  const tenpaiFlags = (g: Game, seat: number) => buildView(g, seat).pub.map((p) => p.tenpai);

  it('同一局面只改别人的暗手和牌墙：看到的东西和决定都一模一样', { timeout: 120000 }, () => {
    const rnd = mulberry32(99);
    let compared = 0, claims = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rules = seed % 3 === 0 ? rulesFor(13) : seed % 5 === 0 ? rulesFor(16, DEFAULT_RULES, false) : DEFAULT_RULES;
      const g = newGame(seed % 4, mulberry32(seed), rules);
      for (let step = 0; step < 400 && g.phase !== 'over'; step++) {
        const s = waitingOn(g)[0];
        const persona = PERSONAS[(s + seed) % 4];
        const a = decide(g, s, persona)!;
        if (step % 3 === 0) {
          for (let k = 0; k < 3; k++) {
            const g2 = reshuffleHidden(g, s, rnd);
            if (JSON.stringify(tenpaiFlags(g2, s)) !== JSON.stringify(tenpaiFlags(g, s))) continue; // 名牌「听」变了就不算同一局面
            expect(buildView(g2, s)).toEqual(buildView(g, s));
            // 名牌「听」和引擎 isTenpai 同一个口径（AI 里先用差几张快筛）
            buildView(g, s).pub.forEach((p, o) => expect(p.tenpai).toBe(o !== s && g.p[o].hand.length % 3 === 1 && isTenpai(g, o)));
            expect(decide(g2, s, persona)).toEqual(a);
            compared++;
            if (g.phase !== 'play') claims++;
          }
        }
        expect(act(g, s, a)).toBeNull();
      }
    }
    expect(compared).toBeGreaterThan(500);
    expect(claims).toBeGreaterThan(20);
  });

  it('别人的暗杠是什么牌看不到', () => {
    const g = table(['123m 456m 789p 234s 68s 5z 3z 1p', '1m 2m 3m 4m 5m 6m 7m 8m 9m 1s 2s 3s']);
    g.p[1].melds.push({ type: 'agang', kind: 20, tiles: [80, 81, 82, 83], from: -1, claimed: -1 });
    const g2: Game = structuredClone(g);
    g2.p[1].melds[0] = { type: 'agang', kind: 30, tiles: [120, 121, 122, 123], from: -1, claimed: -1 };
    expect(buildView(g2, 0)).toEqual(buildView(g, 0));
    expect(decide(g2, 0)).toEqual(decide(g, 0));
  });

  it('View 里没有别人的暗手、牌墙内容', () => {
    const g = newGame(0, mulberry32(5));
    const v = buildView(g, 1);
    const json = JSON.stringify(v);
    expect(json).not.toContain('"wall"');
    for (const p of v.pub) expect(Object.keys(p).sort()).toEqual(['discards', 'flowers', 'melds', 'tenpai']);
    expect(v.hand).toEqual(g.p[1].hand);
  });
});

describe('整局跑：动作都合法（16/13 张、有无得、各人设）', () => {
  it('300 局全是新电脑，每步 act 都返回 null', { timeout: 120000 }, () => {
    let wins = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rules = seed % 4 === 1 ? rulesFor(13) : seed % 4 === 2 ? rulesFor(16, DEFAULT_RULES, false) : seed % 4 === 3 ? rulesFor(13, DEFAULT_RULES, false) : DEFAULT_RULES;
      const g = newGame(seed % 4, mulberry32(seed * 31), rules);
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        const s = waitingOn(g)[0];
        const a = decide(g, s, i % 5 === 0 ? undefined : PERSONAS[s]);
        expect(a).not.toBeNull();
        // 不打得（只剩得可打时例外）
        if (a!.type === 'discard' && kindOf(a!.tile) === g.deKind) expect(legal(g, s).discard.every((t) => kindOf(t) === g.deKind)).toBe(true);
        expect(act(g, s, a!)).toBeNull();
      }
      expect(g.phase).toBe('over');
      if (g.result!.type === 'win') wins++;
    }
    expect(wins).toBeGreaterThan(150);
  });
});

describe('性能：一次决定几毫秒', () => {
  it('最坏局面（一门清、3 张得、能吃能碰能杠）和随机整局的最慢一步', { timeout: 60000 }, () => {
    // 构造：别人打 5s，seat 0 手里 555s 和 46s 34s 67s，一门几乎全是条子，还有 3 张得
    const g = table(['', '', '', ''], { de: 0 });
    g.p[0].hand = ids(parseKinds('2334455566789s 111m'), new Set([g.deTile]));
    g.p[0].hand.pop();
    g.p[3].hand = ids(parseKinds('5s'), new Set(g.p[0].hand));
    g.phase = 'play'; g.turn = 3; g.drawn = g.p[3].hand[0];
    expect(act(g, 3, { type: 'discard', tile: g.p[3].hand[0] })).toBeNull();
    const L = legal(g, 0);
    expect(L.claim!.peng && L.claim!.gang && L.claim!.chi.length >= 2).toBe(true);
    // Windows 上 process.cpuUsage() 一次跳 15–16ms，无法测单步 15ms 的预算。
    // 该平台用高分辨率墙钟，其他平台继续用 CPU 时间排除调度等待。
    const measureMs = (f: () => void) => {
      if (process.platform === 'win32') {
        const start = performance.now();
        f();
        return performance.now() - start;
      }
      const start = process.cpuUsage();
      f();
      const d = process.cpuUsage(start);
      return (d.user + d.system) / 1000;
    };
    let worst = 0;
    for (let i = 0; i < 50; i++) worst = Math.max(worst, measureMs(() => decide(g, 0, '激进赌徒')));
    // 随机整局
    let max = 0, total = 0, n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const gg = newGame(seed % 4, mulberry32(seed + 1000));
      while (gg.phase !== 'over') {
        const s = waitingOn(gg)[0];
        let a = decide(gg, s, PERSONAS[s])!;
        const d = measureMs(() => { a = decide(gg, s, PERSONAS[s])!; });
        total += d; n++;
        if (seed > 2) max = Math.max(max, d); // 前两局是 JIT 热身
        act(gg, s, a);
      }
    }
    console.log(`bot-ai perf: 构造最坏 ${worst.toFixed(2)}ms，随机整局平均 ${(total / n).toFixed(3)}ms，最慢 ${max.toFixed(2)}ms`);
    expect(worst).toBeLessThan(15);
    expect(max).toBeLessThan(15);
    expect(total / n).toBeLessThan(1);
  });
  it('参数表存在（调参改这里）', () => {
    expect(AI_PARAMS.keepTurnsFast).toBeGreaterThan(0);
  });
});

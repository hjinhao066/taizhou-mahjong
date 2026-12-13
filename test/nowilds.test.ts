// 无赖子版（RULES.md 第 7 节）：不翻得、白板固定当花、跟得有关的番和胡都不算；和 16/13 张互不影响
import { describe, expect, it } from 'vitest';
import { act, legal, newGame, waitingOn, type Game } from '../src/engine/game';
import { rulesFor } from '../src/engine/config';
import { kindOf, mulberry32, parseKinds, RED, WHITE } from '../src/engine/tiles';
import { scoreLoser } from '../src/engine/score';
import { buildGame, fakeIO } from './helpers';
import { Room } from '../src/server/room';
import { choicesFor, describe as describeGame, personaPrompt, systemPrompt } from '../src/server/ai/prompt';
import type { PlayRecord } from '../src/server/accounts';

const N16 = rulesFor(16, undefined, false), N13 = rulesFor(13, undefined, false);
const WILD_KEYS = ['wilds', 'natural', 'selfDrawWild'];
const tileOf = (g: Game, s: number, k: string) => g.p[s].hand.find((t) => kindOf(t) === parseKinds(k)[0])!;

describe('无赖子版', () => {
  it('四种组合的规则：张数和得互不影响', () => {
    expect([rulesFor(16), rulesFor(13), N16, N13].map((r) => [r.handSize, r.wilds])).toEqual([[16, true], [13, true], [16, false], [13, false]]);
    expect(N16.noWildsFan).toBe(0);
  });

  it('永远不翻得：没有赖子，白板当花（13 张版是普通字牌），红中是普通牌', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const g = newGame(seed % 4, mulberry32(seed), seed % 2 ? N16 : N13);
      expect(g.deKind).toBe(-1);
      expect(g.deTile).toBe(-1);
      // RULES v2：13 张无赖子版白板是普通字牌，没有花
      expect(g.flowerKind).toBe(seed % 2 ? WHITE : -1);
      for (const p of g.p) for (const t of p.flowers) expect(kindOf(t)).toBe(WHITE);
      if (!(seed % 2)) for (const p of g.p) expect(p.flowers.length).toBe(0);
    }
    // 同一副牌：有得局会翻尾牌，无赖子局那张还留在牌墙里
    const a = newGame(0, mulberry32(7)), b = newGame(0, mulberry32(7), N16);
    expect(a.deTile).toBeGreaterThanOrEqual(0);
    expect(b.wall.length).toBe(a.wall.length + 1 - (b.p.reduce((x, p) => x + p.flowers.length, 0) - a.p.reduce((x, p) => x + p.flowers.length, 0)));
  });

  it('13 张版得是白板时红中也不当花（RULES v2，13 张版没有花）；无赖子局红中留在手里', () => {
    const hands = ['123m 456m 789m 3s 99p 5z 5z', '234p 567p 789s 11z 45s', '2z 3z 4z 2z 3z 4z 77p 88p 13p 6z', '678s 678s 234m 11p 6z 6z'];
    const g = buildGame({ rules: N13, hands, de: '7z' });
    expect(g.p[0].hand.filter((t) => kindOf(t) === RED).length).toBe(2);
    expect(g.p[0].flowers.length).toBe(0);
    const w = buildGame({ rules: rulesFor(13), hands, de: '7z' });
    // RULES v2：13 张版没有花，红中不再顶上当花，留在手里
    expect(w.flowerKind).toBe(-1);
    expect(w.p[0].flowers.length).toBe(0);
    expect(w.p[0].hand.filter((t) => kindOf(t) === RED).length).toBe(2);
  });

  it('无赖子胡牌：算分里没有任何跟得有关的项（平胡 20，有得局同一手是 40）', () => {
    const hands = ['123m 456m 789m 3s 99p 1z 2z', '234p 567p 789s 11z 45s', '2z 3z 4z 2z 3z 4z 77p 88p 13p 5z', '678s 678s 234m 11p 6z 6z'];
    const play = (rules = N13) => {
      const g = buildGame({ rules, hands, de: '9m' });
      act(g, 0, { type: 'discard', tile: tileOf(g, 0, '3s') });
      expect(g.claims[1]!.hu).toBe(true);
      for (const s of waitingOn(g)) act(g, s, s === 1 ? { type: 'hu' } : { type: 'pass' });
      return g.result!;
    };
    const r = play();
    expect(r.winner).toBe(1);
    const sc = r.players![1].score;
    expect(sc.items.map((i) => i.k)).toEqual(expect.arrayContaining(['ping', 'base']));
    for (const p of r.players!) for (const it of p.score.items) {
      expect(WILD_KEYS).not.toContain(it.k);
      expect(it.label).not.toMatch(/得/);
    }
    expect(sc.fan).toBe(1);
    expect(sc.points).toBe(20);
    expect(r.money.reduce((a, b) => a + b, 0)).toBe(0);
    expect(play(rulesFor(13)).players![1].score.points).toBe(40);
    // 「无得」那 1 番是配置项：改成 1 就照算
    const keep = play({ ...N13, noWildsFan: 1 }).players![1].score;
    expect(keep.items.find((i) => i.k === 'wilds')).toMatchObject({ n: 0, fan: 1 });
    expect(keep.points).toBe(40);
  });

  it('无赖子局里，原本要靠得才能胡的牌不能胡', () => {
    // 1 号家缺一张，有得局手里那张 9 万（得）能顶上，无赖子局 9 万只当 9 万
    const hands = ['123m 456m 789m 3s 99p 1z 2z', '234p 567p 789s 1z 9m 45s', '2z 3z 4z 2z 3z 4z 77p 88p 13p 5z', '678s 678s 234m 11p 6z 6z'];
    const w = buildGame({ rules: rulesFor(13), hands, de: '9m' });
    act(w, 0, { type: 'discard', tile: tileOf(w, 0, '3s') });
    expect(w.claims[1]?.hu).toBe(true);
    const n = buildGame({ rules: N13, hands, de: '9m' });
    act(n, 0, { type: 'discard', tile: tileOf(n, 0, '3s') });
    expect(n.claims[1]?.hu ?? false).toBe(false);
    expect(legal(n, 1).hu).toBeFalsy();
  });

  it('未胡家 3 张同样的牌不算「3 张得」的 8 胡 2 番', () => {
    const inp = { seatWind: 28, melds: [], flowers: 0, handKinds: [], wilds: 3 };
    expect(scoreLoser(inp, rulesFor(16)).items.some((i) => i.k === 'wilds')).toBe(true);
    expect(scoreLoser(inp, N16).items.some((i) => i.k === 'wilds')).toBe(false);
  });

  it('房主开关「得：有/无」：别人不能改、一局中间不能改、局间能改；开局按设置；战绩记无赖子', () => {
    const f = fakeIO(4);
    const recs: PlayRecord[] = [];
    f.io.record = (x) => recs.push(...x);
    const r = Room.create('71234', f.io);
    r.connect('A', 'A', { uid: 3, name: 'Alpha' }); r.connect('B', 'B');
    expect(r.view(0).wilds).toBe(true);
    expect(r.handle('B', { t: 'wilds', v: false })).toBe('hostOnly');
    expect(r.handle('A', { t: 'wilds', v: 'no' as any })).toBe('unknown');
    expect(r.handle('A', { t: 'wilds', v: false })).toBeNull();
    expect(r.handle('A', { t: 'tiles', v: 13 })).toBeNull();
    expect(r.view(0).wilds).toBe(false);
    r.handle('A', { t: 'start' });
    const g = r.d.game!;
    expect(g.rules.wilds).toBe(false);
    expect(g.rules.handSize).toBe(13);
    expect(g.deKind).toBe(-1);
    expect((r.view(0) as any).game.wilds).toBe(false);
    expect(r.handle('A', { t: 'wilds', v: true })).toBe('notDuringHand');
    r.d.seats[0]!.auto = true; r.d.seats[1]!.auto = true;
    for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) f.run(1000);
    expect(r.d.stage).toBe('result');
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ uid: 3, tiles: 13, wilds: false });
    expect(r.handle('A', { t: 'wilds', v: true })).toBeNull();
    r.handle('A', { t: 'next' }); r.handle('B', { t: 'next' });
    expect(r.d.game!.rules.wilds).not.toBe(false);
    expect(r.d.game!.deKind).toBeGreaterThanOrEqual(0);
    expect(r.d.game!.rules.handSize).toBe(13);
  });

  it('大模型提示词：无赖子局不提得和得的番，16/13 张照样对', () => {
    for (const t of [16, 13] as const) {
      const p = systemPrompt(t, false);
      expect(p).toContain('无赖子');
      expect(p).not.toMatch(/得（赖子）：开局|自摸得|得还原|张得|得是宝|改由红中当花/);
      expect(p).toContain(t === 13 ? '4 组' : '5 组');
    }
    expect(systemPrompt(16, true)).toContain('得是宝');
    expect(personaPrompt('激进赌徒', false)).not.toContain('留得');
    expect(personaPrompt('激进赌徒', true)).toContain('留得');
    const g = newGame(0, mulberry32(3), N16);
    const s = waitingOn(g)[0];
    const text = describeGame(g, s, choicesFor(g, s));
    expect(text).toContain('这桌无赖子，没有得');
    expect(text).not.toContain('[得]');
  });
});

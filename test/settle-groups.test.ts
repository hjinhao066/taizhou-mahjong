// 老大 12-12：结算页按「组」摆胡家的牌。引擎把算分用的那种拆法放进结算结果
import { describe, expect, it } from 'vitest';
import { act, newGame, type Game } from '../src/engine/game';
import { kindOf, mulberry32, parseKinds, WHITE } from '../src/engine/tiles';
import { scoreWinner, scoreWith } from '../src/engine/score';
import { DEFAULT_RULES } from '../src/engine/config';

const K = (s: string) => parseKinds(s)[0];
/** 庄家 0 摆好 17 张，最后一张当刚摸的，直接自摸 */
function zimoGame(hand: string, de: string): Game {
  const g = newGame(0, mulberry32(1));
  const used = new Set<number>();
  const id = (k: number) => { for (let i = 0; i < 4; i++) if (!used.has(k * 4 + i)) { used.add(k * 4 + i); return k * 4 + i; } throw new Error('too many ' + k); };
  g.deKind = K(de); g.flowerKind = WHITE;
  const others = ['19s 19p 1234z 56z 147s 25p', '12m 689m 77m 2356s 346p', '24m 55m 88s 11p 3z 4z 456s'];
  g.p[0] = { hand: parseKinds(hand).map(id), melds: [], flowers: [], discards: [], noHu: false, noPeng: [], chiBan: -1 };
  for (let s = 1; s < 4; s++) g.p[s] = { hand: parseKinds(others[s - 1]).map(id), melds: [], flowers: [], discards: [], noHu: false, noPeng: [], chiBan: -1 };
  g.p[0].flowers = [WHITE * 4, WHITE * 4 + 1];
  const rest: number[] = [];
  for (let t = 0; t < 136; t++) if (!used.has(t) && kindOf(t) !== WHITE && kindOf(t) !== g.deKind) rest.push(t);
  g.wall = rest.slice(0, 60);
  g.turn = 0; g.phase = 'play'; g.drawn = g.p[0].hand.at(-1)!; g.firstTurn = false;
  return g;
}

describe('结算拆法', () => {
  it('带得的自摸：groups 覆盖全部手牌、得标出当哪张，和算分用的拆法一致', () => {
    // 567m 456s 789s 111z 22z 34m + 刚摸的一张得（8p）：得顶 2m 或 5m
    const g = zimoGame('567m 456s 789s 111z 22z 34m 8p', '8p');
    expect(act(g, 0, { type: 'hu' })).toBeNull();
    const r = g.result!;
    expect(r.winner).toBe(0);
    const P = r.players![0];
    const groups = P.groups!;
    expect(groups).toBeDefined();
    // 每张手牌都在且只在一组里
    const all = groups.flatMap((x) => x.tiles).sort((a, b) => a - b);
    expect(all).toEqual(P.hand.slice().sort((a, b) => a - b));
    // 得：当它顶替的那张
    const wild = groups.flatMap((x) => x.wild.map((w) => ({ id: x.tiles[w.idx], as: w.as })));
    expect(wild.length).toBe(1);
    expect(kindOf(wild[0].id)).toBe(K('8p'));
    expect([K('2m'), K('5m')]).toContain(wild[0].as);
    // 将只有一组
    expect(groups.filter((x) => x.kind === 'pair').length).toBe(1);
    // 胡的那张（刚摸的得）在组里标出来
    expect(groups.some((x) => x.tiles.includes(r.winTile))).toBe(true);
    // 花另外给
    expect(P.flowers.length).toBe(2);
  });
  it('scoreWinner 给出的拆法就是最高分那种：按它重算分数一样', () => {
    const inp = { seatWind: 0, deKind: K('8p'), flowerKind: WHITE, melds: [], flowers: 2,
      handKinds: parseKinds('567m 456s 789s 111z 22z 34m'), wilds: 1, winTile: 'wild' as const,
      selfDraw: true, robKong: false, kongBloom: false, lastTile: false };
    const s = scoreWinner(inp, DEFAULT_RULES);
    expect(s.groups).toBeDefined();
    const again = scoreWith(inp, s.groups!, s.winAt!, DEFAULT_RULES);
    expect(again.points).toBe(s.points);
    expect(again.raw).toBe(s.raw);
    expect(again.items).toEqual(s.items);
  });
});

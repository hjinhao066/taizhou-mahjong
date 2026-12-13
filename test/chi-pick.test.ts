// 老大 12-12：吃牌自己选拿哪两张。上家打出三萬，手里一二萬、二四萬、四五萬，三种吃法都要给出来，吃哪组就按哪组算
// （吃碰超时默认过：test/room.test.ts「吃碰超时…默认过、不进托管」已覆盖）
import { describe, expect, it } from 'vitest';
import { act, legal } from '../src/engine/game';
import { kindOf, parseKinds } from '../src/engine/tiles';
import { buildGame } from './helpers';

const K = (s: string) => parseKinds(s)[0];
function setup() {
  const g = buildGame({
    dealer: 3,
    hands: ['12m 24m 45m 789p 123s 99s 56z', '19m 19p 19s 1234z 56z 258s 3p', '678m 678m 456p 456p 77s 88s', '3m 147p 258p 369s 147s 1234z'],
    de: '9m',
  });
  const three = g.p[3].hand.find((t) => kindOf(t) === K('3m'))!;
  expect(act(g, 3, { type: 'discard', tile: three })).toBeNull();
  return g;
}

describe('吃牌自己选', () => {
  it('上家打三萬：给出 1-2-3、2-3-4、3-4-5 三种吃法', () => {
    const g = setup();
    const opts = legal(g, 0).claim!.chi.map((p) => p.map(kindOf));
    expect(opts).toEqual([[K('1m'), K('2m')], [K('2m'), K('4m')], [K('4m'), K('5m')]]);
  });
  it.each([0, 1, 2])('选第 %i 种：吃进的组就是选中的那两张加三萬', (i) => {
    const g = setup();
    const pair = legal(g, 0).claim!.chi[i];
    expect(act(g, 0, { type: 'chi', tiles: pair })).toBeNull();
    for (const s of [1, 2]) if (g.claims[s] && !g.responses[s]) act(g, s, { type: 'pass' });
    const m = g.p[0].melds[0];
    expect(m.type).toBe('chi');
    expect(m.tiles.slice(0, 2)).toEqual(pair);
    expect(pair.every((t) => !g.p[0].hand.includes(t))).toBe(true);
  });
});

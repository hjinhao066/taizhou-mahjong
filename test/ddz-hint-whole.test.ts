// 整手一把能出完时，提示第一个给整手、电脑也一把出完（找虫 12-13 第 1 条：拆牌会把带 2、带王的翅膀拆开）
import { describe, expect, it } from 'vitest';
import { parseRanks, pickIds } from '../src/games/ddz/cards';
import { newGame } from '../src/games/ddz/game';
import { FOUR, rulesFor } from '../src/games/ddz/rules';
import { mulberry32 } from '../src/engine/tiles';
describe('整手一把能出完：提示第一个就给整手，电脑也一把出完（找虫 12-13 第 1 条）', () => {
  const cases: [string, typeof FOUR, string][] = [
    ['四人', FOUR, '888999 22 AA'], ['四人', FOUR, '888999 DD 77'], ['四人', FOUR, '555 22'], ['经典', rulesFor('classic'), '888999 2 A'], ['经典', rulesFor('classic'), '333 D'],
  ];
  for (const [name, R, str] of cases) {
    it(`${name} ${str}`, async () => {
      const { decide, hints } = await import('../src/games/ddz/bot');
      const g = newGame(R, 0, mulberry32(4));
      const pool = Array.from({ length: R.decks * 54 }, (_, i) => i);
      const hand = pickIds(parseRanks(str.replace(/ /g, '')), pool)!;
      g.phase = 'play'; g.landlord = 0; g.turn = 0; g.lead = null; g.hands[0] = hand;
      expect(hints(g, 0)[0]?.length).toBe(hand.length);
      const a = decide(g, 0);
      expect(a.type === 'play' && a.cards.length).toBe(hand.length);
    });
  }
});

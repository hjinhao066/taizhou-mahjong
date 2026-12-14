// 牌友记忆句在客户端：phrase(i) 超出全部 PHRASES（12-14 起 28 句）的编号读记忆表，中英文都有；旧编号、越界编号照旧。
import { expect, it } from 'vitest';
import { MEMORY_FIRST, MEMORY_LINES, PHRASES, PHRASES_EN } from '../src/engine/chat';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { phrase, setLang } = await import('../src/client/i18n');

it('phrase(i)：原有 0–27 号照旧，MEMORY_FIRST（28）起读记忆表（中英各一份），越界和非整数是空串', () => {
  setLang('zh');
  PHRASES.forEach((p, i) => expect(phrase(i)).toBe(p));
  MEMORY_LINES.forEach((l, i) => expect(phrase(MEMORY_FIRST + i)).toBe(l.zh));
  setLang('en');
  PHRASES_EN.forEach((p, i) => expect(phrase(i)).toBe(p));
  MEMORY_LINES.forEach((l, i) => expect(phrase(MEMORY_FIRST + i)).toBe(l.en));
  for (const i of [-1, 1.5, NaN, MEMORY_FIRST + MEMORY_LINES.length, 999]) expect(phrase(i), String(i)).toBe('');
  setLang('zh');
});

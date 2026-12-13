// dir3 13：英文界面的昵称不能读到对象原型上的属性
import { expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { seatName, setLang } = await import('../src/client/i18n');
it('dir3 13 叫 constructor、toString 的玩家英文界面照原样显示；电脑名照样翻译', () => {
  setLang('en');
  expect(seatName('constructor')).toBe('constructor');
  expect(seatName('toString')).toBe('toString');
  expect(seatName('阿福')).toBe('Ah Fu');
});

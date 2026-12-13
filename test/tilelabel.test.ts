// -27 给老外看牌（老大 12-13）：英文角标、全名、角标开关默认值、图例只弹一次
import { beforeEach, expect, it } from 'vitest';
const mem = new Map<string, string>();
const ss = new Map<string, string>();
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
(globalThis as any).sessionStorage = { getItem: (k: string) => ss.get(k) ?? null, setItem: (k: string, v: string) => void ss.set(k, v) };
const { setLang, tileName } = await import('../src/client/i18n');
const L = await import('../src/client/tilelabel');
beforeEach(() => { mem.clear(); ss.clear(); });

it('角标：万 C、条 B、筒 D；风 E S W N；箭 Red Grn Wht', () => {
  expect([0, 4, 8].map(L.tileLabel)).toEqual(['1C', '5C', '9C']);
  expect([9, 15].map(L.tileLabel)).toEqual(['1B', '7B']);
  expect([18, 20, 26].map(L.tileLabel)).toEqual(['1D', '3D', '9D']);
  expect([27, 28, 29, 30].map(L.tileLabel)).toEqual(['E', 'S', 'W', 'N']);
  expect([31, 32, 33].map(L.tileLabel)).toEqual(['Red', 'Grn', 'Wht']);
});
it('全名：5 of Bamboo、Red Dragon；风牌不带 wind', () => {
  expect(L.tileFull(13)).toBe('5 of Bamboo');
  expect(L.tileFull(4)).toBe('5 of Characters');
  expect(L.tileFull(22)).toBe('5 of Dots');
  expect([27, 28, 29, 30].map(L.tileFull)).toEqual(['East', 'South', 'West', 'North']);
  expect([31, 32, 33].map(L.tileFull)).toEqual(['Red Dragon', 'Green Dragon', 'White Dragon']);
  for (let k = 0; k < 34; k++) expect(L.tileFull(k)).not.toMatch(/wind/i);
});
it('英文牌名（读屏用的 alt）：箭牌叫 Red / Green / White Dragon，风牌不带 wind', () => {
  setLang('en');
  expect([31, 32, 33].map(tileName)).toEqual(['Red Dragon', 'Green Dragon', 'White Dragon']);
  expect(tileName(27)).toBe('East');
});
it('角标开关：英文默认开、中文默认关，各记各的', () => {
  setLang('en');
  expect(L.labelsOn()).toBe(true);
  expect(L.labelHtml(13)).toContain('5B');
  setLang('zh');
  expect(L.labelsOn()).toBe(false);
  expect(L.labelHtml(13)).toBe('');
  L.setLabels(true);
  expect(L.labelsOn()).toBe(true);
  setLang('en');
  L.setLabels(false);
  expect(L.labelHtml(13)).toBe('');
  setLang('zh');
  expect(L.labelsOn()).toBe(true);
});
it('图例：英文才弹，一个标签页只弹一次，勾了不再提示就不弹', () => {
  setLang('zh');
  expect(L.legendDue()).toBe(false);
  setLang('en');
  expect(L.legendDue()).toBe(true);
  L.legendShown();
  expect(L.legendDue()).toBe(false);
  ss.clear();
  L.setLegendOff(true);
  expect(L.legendDue()).toBe(false);
  L.setLegendOff(false);
  expect(L.legendDue()).toBe(true);
});

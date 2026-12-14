// RULES.md v2 第 6 节（老大 12-13）：13 张版白板顶替本局得原来那张牌。首页卡片、教程、规则页的说明都跟引擎开关 WHITE_SUB_13 走：
// 开关随 RULES v2 一起打开：首页卡片补一句；规则页、教程按牌桌张数写（13 张是顶替的说法），16 张房间不变。
import { describe, expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { setLang } = await import('../src/client/i18n');
const { rulesHTML } = await import('../src/client/rules');
const { tutorialPages } = await import('../src/client/tutorial');
const { howtoCard } = await import('../src/client/howto');
const { WHITE_SUB_13 } = await import('../src/engine/config');

const row = (ks: number[]) => ks.map((k) => `[${k}]`).join('');
const CJK = /[㐀-鿿]/;
const strip = (h: string) => h.replace(/<[^>]+>/g, ' ');

describe('13 张版白板说明', () => {
  it('13 张房间的规则页（有得、无得两种）胡表、番表都没有「每张花」；16 张照旧有（12-13 遗留）', () => {
    for (const lng of ['zh', 'en'] as const) {
      setLang(lng);
      const flower = lng === 'zh' ? '每张花' : 'Each flower';
      expect(strip(rulesHTML(13, true, true)), `${lng} 13 张有得`).not.toContain(flower);
      expect(strip(rulesHTML(13, false, true)), `${lng} 13 张无得`).not.toContain(flower);
      expect(strip(rulesHTML(16, true, true)), `${lng} 16 张`).toContain(flower);
      expect(strip(rulesHTML(13, true, false)), `${lng} 13 张、开关关着（白板还是花）`).toContain(flower);
    }
    setLang('zh');
  });
  it('RULES v2 和引擎一起上线，开关打开：默认参数下首页卡片补一句，13 张房间的教程和规则页不再说白板是花', () => {
    expect(WHITE_SUB_13).toBe(true);
    expect(howtoCard('zh')).toContain('13 张版');
    expect(tutorialPages('zh', row, 13, true).map((p) => p.title)).not.toContain('白板 = 花');
    setLang('zh');
    expect(rulesHTML(13, true)).not.toContain('白板是花');
  });

  it('首页卡片：开了以后第 3 条后面补一句（中英），关着没有；英文没有汉字', () => {
    expect(strip(howtoCard('zh', true))).toContain('13 张版：白板不当花，有得时当本局得原来那张牌用');
    const en = strip(howtoCard('en', true));
    expect(en).toContain("13-tile mode: White is not a flower; with Wilds it plays as the Wild&#39;s original tile");
    expect(en).not.toMatch(CJK);
    expect(howtoCard('zh', false)).not.toContain('howto-note');
  });

  for (const lang of ['zh', 'en'] as const) {
    it(`教程（${lang}）：13 张房间白板一页改说法（有得 / 无得两种），16 张房间不变`, () => {
      const t = (tiles: 13 | 16, wilds: boolean) => tutorialPages(lang, row, tiles, wilds, true).map((p) => p.title);
      const flower = lang === 'zh' ? '白板 = 花' : 'White Dragon = Flower';
      expect(t(16, true)).toContain(flower);
      expect(t(13, true)).not.toContain(flower);
      expect(t(13, true)).toContain(lang === 'zh' ? '白板 = 得原来那张' : "White Dragon = the Wild's tile");
      expect(t(13, false)).toContain(lang === 'zh' ? '白板 = 普通字牌' : 'White Dragon = ordinary honor');
      if (lang === 'en') for (const p of tutorialPages('en', row, 13, true, true)) expect(strip(p.title + p.body)).not.toMatch(CJK);
    });

    it(`规则页（${lang}）：13 张房间第 1 节不说白板是花，第 6 节多一条、不再说「花」也一样；16 张房间第 1 节照旧`, () => {
      setLang(lang);
      const r13 = rulesHTML(13, true, true), r16 = rulesHTML(16, true, true), r13nw = rulesHTML(13, false, true);
      const flower = lang === 'zh' ? '白板是花' : 'White is the flower.';
      expect(r16).toContain(flower);
      expect(r13).not.toContain(flower);
      expect(r13).toContain(lang === 'zh' ? '白板不当花' : 'White is not a flower');
      expect(r13nw).toContain(lang === 'zh' ? '普通字牌' : 'ordinary honor tile');
      expect(r13).not.toContain(lang === 'zh' ? '得（赖子）、花、吃碰杠' : 'Wilds, flowers, claims');
      if (lang === 'en') expect(strip(r13)).not.toMatch(CJK);
    });
  }
});

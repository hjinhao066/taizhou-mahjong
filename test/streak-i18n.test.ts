// 连庄、主屏幕更新、二维码的界面文字：中英两份键一样，英文里没有汉字（同 p2-i18n 的要求）
import { describe, expect, it } from 'vitest';

describe('新功能的界面文字', () => {
  it('中英键一一对应，英文没有汉字，数字称呼对', async () => {
    (globalThis as any).window ??= globalThis;
    (globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {} };
    (globalThis as any).document ??= { addEventListener: () => {}, visibilityState: 'visible', hidden: false, createElement: () => ({}) };
    (globalThis as any).addEventListener ??= () => {};
    const { STREAK_TEXT, streakWord, cnNum } = await import('../src/client/streak');
    const { PWA_TEXT } = await import('../src/client/pwa');
    const { SHARE_TEXT } = await import('../src/client/share');
    for (const d of [STREAK_TEXT, PWA_TEXT, SHARE_TEXT]) {
      expect(Object.keys(d.en).sort()).toEqual(Object.keys(d.zh).sort());
      for (const v of Object.values(d.en)) expect(v).not.toMatch(/[㐀-鿿＀-￯]/);
    }
    expect([1, 2, 3, 10, 11, 20, 21, 99].map((n) => streakWord(n, 'zh'))).toEqual(['连庄！', '二连庄！', '三连庄！', '十连庄！', '十一连庄！', '二十连庄！', '二十一连庄！', '九十九连庄！']);
    expect(cnNum(120)).toBe('120');
    expect([1, 2, 3, 4].map((n) => streakWord(n, 'en'))).toEqual(['Streak!', 'Double streak!', 'Triple streak!', 'Streak ×4!']);
  });
});

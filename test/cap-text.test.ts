// 老大 12-14 定：先进位再看封顶，原始 391～399 进位成 400 也算劣子（RULES.md 第 100、101 行）。规则页照这个写清楚
import { describe, expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { setLang } = await import('../src/client/i18n');
const { rulesHTML } = await import('../src/client/rules');
const strip = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('规则页：进位后再看封顶', () => {
  it('中文写明「进位后」到封顶算劣子，391～399 也算', () => {
    setLang('zh');
    const h = strip(rulesHTML(16, true));
    expect(h).toContain('封顶（劣子）：进位后到 400 及以上按 400 算');
    expect(h).toContain('原始 391～399 进位成 400，也算劣子');
  });
  it('英文同样写明，整页没有中文', () => {
    setLang('en');
    const h = strip(rulesHTML(16, true));
    expect(h).toContain('Cap (Liezi): if the rounded points reach 400 or more, they count as 400');
    expect(h).toContain('391–399 rounds up to 400 and is capped too');
    expect(/[㐀-鿿]/.test(h.replace(/得|劣子|扔弹/g, ''))).toBe(false);
    setLang('zh');
  });
});

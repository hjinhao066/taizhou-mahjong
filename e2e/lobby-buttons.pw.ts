// 老大 12-13：房间准备页的次级按钮（复制邀请/观战链接、加电脑、坐这里）原来是深色半透明底，叠在米白弹窗上发灰像禁用。
// 现在米白底 + 金边 + 深红字；文字对比 ≥4.5:1；320 宽空座位一行放下两个按钮、不横向溢出
import { expect, test } from '@playwright/test';

const lum = (rgb: string) => { const m = rgb.match(/[\d.]+/g)!.map(Number); const f = (v: number) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
const cr = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

for (const [w, h] of [[1366, 860], [320, 640]] as const) {
  test(`准备页次级按钮能一眼看出能点（${w}×${h}）`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口在用例里切');
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
    await page.goto('/?lang=zh');
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    for (const q of ['[data-act="copyInvite"]', '[data-act="copyWatch"]', '.seat-row.empty [data-act="addBot"]', '.seat-row.empty [data-act="sit"]']) {
      const s = await page.locator(q).first().evaluate((e) => { const c = getComputedStyle(e); return { ink: c.color, img: c.backgroundImage, bg: c.backgroundColor, dis: (e as HTMLButtonElement).disabled }; });
      expect(s.dis, q).toBe(false);
      expect(s.img, q).toContain('gradient'); // 米白渐变底，不是深色半透明
      expect(cr(s.ink, 'rgb(248, 235, 198)'), q).toBeGreaterThanOrEqual(4.5); // 对渐变最深处也够
    }
    if (w === 320) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const row = page.locator('.seat-row.empty').first();
      const [rb, b1, b2] = await Promise.all([row.boundingBox(), row.locator('[data-act="sit"]').boundingBox(), row.locator('[data-act="addBot"]').boundingBox()]);
      expect(Math.abs(b1!.y - b2!.y)).toBeLessThan(2); // 同一行
      expect(b2!.x + b2!.width).toBeLessThanOrEqual(rb!.x + rb!.width); // 不出框
    }
    await ctx.close();
  });
}

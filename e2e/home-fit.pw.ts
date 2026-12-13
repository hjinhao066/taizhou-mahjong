// 老大 12-12（13、14 寸 Windows 笔记本）：一进首页不用滚动就能看到「开始游戏」和「加入」
import { expect, test } from '@playwright/test';

const SIZES: [string, number, number, boolean][] = [
  ['1366×768 笔记本', 1280, 577, false],
  ['1920×1080 开 150%', 1280, 600, false],
  ['1920×1080 开 125%', 1536, 730, false],
  ['矮窗口', 1024, 500, false],
  ['iPad 横屏', 1180, 820, true],
  ['手机横屏', 844, 390, true],
];

for (const [label, width, height, touch] of SIZES) {
  test(`首页 ${label} ${width}×${height}：开始游戏、加入都完整在第一屏`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    for (const lang of ['zh', 'en']) {
      await page.goto(`/?lang=${lang}`);
      for (const sel of ['[data-act="quick"]', '.join [data-act="join"]', '#code']) {
        const b = (await page.locator(sel).boundingBox())!;
        expect(b, `${lang} ${sel}`).toBeTruthy();
        expect(b.y >= 0 && b.y + b.height <= height && b.x >= 0 && b.x + b.width <= width, `${lang} ${sel} ${JSON.stringify(b)}`).toBe(true);
      }
      expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= innerHeight + 1), `${lang} 不用滚动`).toBe(true);
    }
    await ctx.close();
  });
}

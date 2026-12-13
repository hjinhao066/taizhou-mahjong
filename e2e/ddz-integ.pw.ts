// 复审 25：斗地主接进麻将平台的几处衔接
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

// 25-3、25-4：首页「麻将 / 斗地主」两个标签，触屏不小于 44px，矮横屏也不被顶栏压住
for (const [w, h] of [[568, 320], [844, 390], [390, 844], [1180, 820]] as const) {
  test(`选游戏标签 ${w}×${h}：44px、点得到；开始游戏和加入还在第一屏`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    for (const lang of ['zh', 'en']) {
      await p.goto(`/?lang=${lang}`);
      for (const sel of ['.games a:nth-child(1)', '.games a:nth-child(2)', '[data-act="quick"]', '.join [data-act="join"]']) {
        const r = await p.locator(sel).evaluate((e) => {
          const q = e.getBoundingClientRect();
          const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
          return { h: q.height, inView: q.top >= 0 && q.bottom <= innerHeight && q.left >= 0 && q.right <= innerWidth, hit: !!hit && (hit === e || e.contains(hit)) };
        });
        expect(r.inView, `${lang} ${sel} 在第一屏`).toBe(true);
        expect(r.hit, `${lang} ${sel} 没被盖住`).toBe(true);
        if (sel.startsWith('.games')) expect(r.h, `${lang} ${sel} 高`).toBeGreaterThanOrEqual(44);
      }
    }
    await ctx.close();
  });
}

// 25-2：在斗地主页打开麻将房间的观战链接，跳回麻将页还是观战，不占座
test('斗地主页打开麻将房间的观战链接：回到麻将页仍是观战', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', '和尺寸无关');
  await page.goto('/?lang=zh');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code as string);
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  const g = await ctx.newPage();
  await g.goto(`/ddz?room=${code}&watch=1`);
  await expect.poll(() => g.url()).toMatch(new RegExp(`/\\?room=${code}&watch=1`));
  await expect.poll(() => g.evaluate(() => (window as any).__mj?.view?.me ?? null)).toBe(-1);
  const humans = await page.evaluate(() => (window as any).__mj.view.seats.filter((s: any) => s && !s.bot).length);
  expect(humans).toBe(1);
  await ctx.close();
});

// 25-5：斗地主页也有构建号（主屏幕应用自动更新要比对）、也发访问统计
test('斗地主页：写了构建号，发访问统计', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '和尺寸无关');
  const visit = page.waitForRequest((r) => r.url().includes('/api/visit'));
  await page.goto('/ddz');
  expect(await page.evaluate(() => String((window as any).BUILD ?? ''))).toMatch(/^\d{14}$/);
  await visit;
});

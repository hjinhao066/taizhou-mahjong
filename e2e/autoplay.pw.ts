// 老大 12-12：托管和超时。两个真人：轮到谁，他名牌上的倒计时全桌看得见；超时托管后全桌看到「托管中」，本人看到「当前由电脑托管中」+「我自己打」。
// 一个真人：不自动托管，自己可以点「托管」；剩 1 分钟顶部提醒（服务器 10 分钟作废在 test/autoplay.test.ts）
import { expect, test, type Browser } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

async function guest(browser: Browser, code: string, lang: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { localStorage.setItem('mj-name', 'Guest2'); localStorage.setItem('mj-tut-off', '1'); });
  await p.goto(`/?room=${code}&lang=${lang}`);
  await expect(p.locator('.seat-list, .hand')).toBeVisible();
  return { p, ctx };
}

for (const lang of ['zh', 'en'] as const) {
  const T = lang === 'zh'
    ? { auto: '托管中', note: '当前由电脑托管中', self: '我自己打', on: '托管' }
    : { auto: 'Auto', note: 'The computer is playing for you', self: "I'll play", on: 'Auto-play' };

  test(`两个真人：倒计时全桌可见，超时托管全桌看到（${lang}）`, async ({ page, browser }) => {
    test.setTimeout(90_000);
    await page.goto(`/?lang=${lang}`);
    await page.evaluate(() => localStorage.setItem('mj-name', 'Host'));
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    const code = await page.evaluate(() => (window as any).__mj.view.code as string);
    const g = await guest(browser, code, lang);
    await page.click('[data-act="start"]');
    for (const p of [page, g.p]) await expect(p.locator('.hand .t').first()).toBeVisible();
    // 房主是庄家先出：对家（客人）屏幕上房主的名牌有倒计时
    const hostPlate = g.p.locator('.plate', { hasText: 'Host' });
    await expect(hostPlate.locator('.tcd')).toHaveText(/^\d+$/);
    const n0 = Number(await hostPlate.locator('.tcd').innerText());
    expect(n0).toBeGreaterThan(20);
    // 等房主超时：全桌看到托管中，本人看到提示和「我自己打」
    await expect(hostPlate.locator('.tag', { hasText: T.auto })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.autobar .auto-note')).toHaveText(T.note);
    await expect(page.locator('.autobar [data-act="unauto"]')).toHaveText(T.self);
    await page.click('.autobar [data-act="unauto"]');
    await expect(page.locator('.autobar')).toHaveCount(0);
    await g.ctx.close();
  });

  test(`一个真人：不自动托管，自己点托管；剩 1 分钟顶部提醒（${lang}）`, async ({ page }) => {
    test.setTimeout(90_000);
    await roomWithBots(page, lang);
    // 40 秒不动：不进托管，名牌上不出倒计时
    await page.waitForTimeout(40_000);
    expect(await page.evaluate(() => { const v = (window as any).__mj.view; return v.seats[v.me].auto; })).toBe(false);
    await expect(page.locator('.plate .tcd')).toHaveCount(0);
    // 服务器给了离作废还剩多少
    const left = await page.evaluate(() => (window as any).__mj.voidAt - Date.now());
    expect(left).toBeGreaterThan(8 * 60_000);
    // 顶部提醒：把作废时刻挪到 30 秒后看提示（真等 9 分钟太久）
    await page.evaluate(() => { (window as any).__mj.voidAt = Date.now() + 30_000; });
    await expect(page.locator('#voidbar')).toContainText(lang === 'zh' ? '再不出牌这局就结束了' : 'Play now or this hand ends');
    // 自己点托管
    await page.click(`.icons [data-act="autoOn"]`);
    await expect(page.locator('.autobar .auto-note')).toHaveText(T.note);
    await expect(page.locator(`.icons [data-act="autoOn"]`)).toHaveCount(0);
    await expect(page.locator('#voidbar')).toHaveCount(0);
  });
}

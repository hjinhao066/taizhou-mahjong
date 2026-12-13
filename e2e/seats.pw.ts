// 老大 12-12：选座、换座（局与局之间）。空位直接坐；真人换座对方弹「XX 想和你换座位」，同意才换、拒绝发起方有提示
import { expect, test, type Browser, type Page } from '@playwright/test';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});
async function guest(browser: Browser, code: string, lang: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { localStorage.setItem('mj-name', 'Guest2'); localStorage.setItem('mj-tut-off', '1'); });
  await p.goto(`/?room=${code}&lang=${lang}`);
  await expect(p.locator('.seat-list')).toBeVisible();
  return { p, ctx };
}
const me = (p: Page) => p.evaluate(() => (window as any).__mj.view.me as number);

for (const lang of ['zh', 'en'] as const) {
  const T = lang === 'zh'
    ? { sit: '坐这里', ask: '换座', prompt: '想和你换座位', yes: '同意', no: '拒绝', declined: '对方没同意换座', cool: '过一分钟再问' }
    : { sit: 'Sit here', ask: 'Swap', prompt: 'wants to swap seats with you', yes: 'Accept', no: 'Decline', declined: 'Seat swap declined', cool: 'Try again in a minute' };
  test(`大厅选座、真人换座要对方同意（${lang}）`, async ({ page, browser }) => {
    await page.goto(`/?lang=${lang}`);
    await page.evaluate(() => localStorage.setItem('mj-name', 'Host'));
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    const code = await page.evaluate(() => (window as any).__mj.view.code as string);
    // 空位：直接坐过去
    await page.locator('.seat-row.empty [data-act="sit"]').last().click();
    await expect.poll(() => me(page)).toBe(3);
    await expect(page.locator('.seat-row.empty [data-act="sit"]').first()).toHaveText(T.sit);
    const g = await guest(browser, code, lang);
    const gs = await me(g.p);
    // 房主点客人的座位：客人弹窗，先拒绝
    await page.locator(`.seat-row:has-text("Guest2") [data-act="sit"]`).click();
    await expect(g.p.locator('.swapask')).toContainText(T.prompt);
    await g.p.click(`.swapask [data-act="swapNo"]`);
    await expect(page.locator('#toast')).toContainText(T.declined);
    expect(await me(page)).toBe(3);
    // 马上再问同一个人：60 秒冷却，有提示
    await page.locator(`.seat-row:has-text("Guest2") [data-act="sit"]`).click();
    await expect(page.locator('#toast')).toContainText(T.cool);
    // 反过来客人问房主，房主同意
    await g.p.locator('.seat-row [data-act="sit"]').filter({ hasText: T.ask }).first().click();
    await expect(page.locator('.swapask')).toContainText(T.prompt);
    await expect(page.locator('.swapask [data-act="swapYes"]')).toHaveText(T.yes);
    await page.click('.swapask [data-act="swapYes"]');
    await expect.poll(() => me(page)).toBe(gs);
    await expect.poll(() => me(g.p)).toBe(3);
    await expect(page.locator('.swapask')).toHaveCount(0);
    await g.ctx.close();
  });
}

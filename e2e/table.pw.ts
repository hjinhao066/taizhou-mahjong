// 老大组队实测提的需求（12-12）：结算页准备状态全桌可见、局间加人；只在桌面跑
import { expect, test, type Browser, type Page } from '@playwright/test';
import { doubleTap, fastIfRemote, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

/** A 开房，B 用邀请链接进来，再补两个电脑开打 */
async function twoHumans(page: Page, browser: Browser) {
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Host'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code as string);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => { localStorage.setItem('mj-name', 'Guest'); localStorage.setItem('mj-tut-off', '1'); });
  await p2.goto(`/?room=${code}&lang=en`);
  await expect(p2.locator('.seat-list')).toBeVisible();
  await expect(page.locator('.seat-row .who', { hasText: 'Guest' })).toBeVisible();
  await fastIfRemote(page);
  await page.click('[data-act="start"]'); // 空位开局时自动补电脑
  for (const p of [page, p2]) await expect(p.locator('.hand .t').first()).toBeVisible();
  return { code, p2, ctx };
}
/** 两个真人各自出牌，打到结算 */
async function playToEnd(pages: Page[]) {
  const loop = async (p: Page) => {
    for (;;) {
      const mine = await waitMyTurn(p, true, 180_000);
      if (!mine) return;
      await doubleTap(p, '.hand .t.can >> nth=-1');
      await p.waitForTimeout(150);
    }
  };
  await Promise.all(pages.map(loop));
  for (const p of pages) await expect(p.locator('.sheet .pay')).toBeVisible();
}

test('准备状态全桌可见：A 点下一局，B 马上看到 A 已准备、还在等谁', async ({ page, browser }) => {
  const { p2, ctx } = await twoHumans(page, browser);
  await playToEnd([page, p2]);
  const rowOf = (p: Page, name: string) => p.locator('.pay tbody tr:not(.nr)', { hasText: name });
  await expect(rowOf(p2, 'Host').locator('.rdytag')).toHaveText('Waiting');
  await expect(rowOf(p2, 'Guest').locator('.rdytag')).toHaveText('Waiting');
  await page.click('[data-act="next"]');
  await expect(rowOf(p2, 'Host').locator('.rdytag.on')).toHaveText(/Ready/);
  await expect(rowOf(page, 'Host').locator('.rdytag.on')).toHaveText(/已准备/);
  await expect(page.locator('.sh-foot')).toContainText('还在等：Guest');
  // 电脑一直算准备好
  await expect(p2.locator('.pay tbody tr:not(.nr) .rdytag.on')).toHaveCount(3);
  await ctx.close();
});

/** 新开一个浏览器用邀请链接进房间 */
async function joiner(browser: Browser, code: string, name: string, lang = 'zh') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.addInitScript((n) => { localStorage.setItem('mj-name', n); localStorage.setItem('mj-tut-off', '1'); }, name);
  await p.goto(`/?room=${code}&lang=${lang}`);
  return { p, ctx };
}

test('局中进来：先观战、提示这局打完入座；结算时自动顶掉电脑，累计分 0', async ({ page, browser }) => {
  const { code, p2, ctx } = await twoHumans(page, browser);
  const c = await joiner(browser, code, 'Cici');
  await expect(c.p.locator('.netbar.queue')).toHaveText('这局打完你就入座');
  await expect(c.p.locator('.watching')).toBeVisible();
  await expect(c.p.locator('.hand .t.can')).toHaveCount(0);
  expect(await c.p.locator('#toast').count()).toBe(0);
  await playToEnd([page, p2]);
  // 打完这局：Cici 顶掉一个电脑坐下，自己有座位、累计分 0，上一局那行还是原来电脑的名字
  await expect.poll(() => c.p.evaluate(() => (window as any).__mj.view?.me ?? -1)).toBeGreaterThanOrEqual(0);
  await expect(c.p.locator('.netbar.queue')).toHaveCount(0);
  const mine = await c.p.evaluate(() => { const v = (window as any).__mj.view; return { score: v.seats[v.me].score, bot: v.seats[v.me].bot, playedMe: v.playedMe }; });
  expect(mine).toEqual({ score: 0, bot: false, playedMe: -1 });
  await expect(page.locator('.pay tbody tr:not(.nr)', { hasText: 'Cici' })).toHaveCount(1); // 只在准备标签里出现一次
  await expect(page.locator('.pay .youtag')).toHaveCount(1);
  await expect(c.p.locator('.pay .youtag')).toHaveCount(0); // 新人不是上一局的付款人
  await ctx.close(); await c.ctx.close();
});

test('结算页进来：就地顶掉电脑，全桌看到「XX 加入了」；房主能请电脑离座', async ({ page, browser }) => {
  const { code, p2, ctx } = await twoHumans(page, browser);
  await playToEnd([page, p2]);
  await expect(page.locator('.pay [data-act="removeBot"]')).toHaveCount(2);
  await expect(p2.locator('.pay [data-act="removeBot"]')).toHaveCount(0); // 不是房主没有
  const c = await joiner(browser, code, 'Cici');
  await expect(page.locator('#toast')).toHaveText('Cici 加入了');
  await expect(p2.locator('#toast')).toHaveText('Cici joined');
  await expect.poll(() => c.p.evaluate(() => (window as any).__mj.view?.me ?? -1)).toBeGreaterThanOrEqual(0);
  await expect(c.p.locator('.sheet .pay')).toBeVisible();
  // 顶掉一个，还剩一个电脑；房主请它走
  await expect(page.locator('.pay [data-act="removeBot"]')).toHaveCount(1);
  await page.click('.pay [data-act="removeBot"]');
  await expect(page.locator('.pay [data-act="removeBot"]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__mj.view.seats.filter((x: any) => x === null).length)).toBe(1);
  await ctx.close(); await c.ctx.close();
});

test('四个真人坐满：第五个人只能观战排队，不报满', async ({ page, browser }) => {
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Host'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code as string);
  const others = [];
  for (const n of ['Bea', 'Cici', 'Dee']) {
    const j = await joiner(browser, code, n);
    await expect(j.p.locator('.seat-list')).toBeVisible();
    others.push(j);
  }
  await expect(page.locator('.seat-row .who')).toHaveCount(4);
  const e = await joiner(browser, code, 'Evan', 'en');
  await expect(e.p.locator('.netbar.queue')).toHaveText("You'll join next hand");
  expect(await e.p.locator('#toast').count()).toBe(0);
  expect(await e.p.evaluate(() => (window as any).__mj.view?.me)).toBe(-1);
  // 有人点离开（掉线的座位留着等他回来，不算走）：Evan 入座
  await others[2].p.click('.sheet [data-act="leave"]');
  const ok = others[2].p.locator('[data-act="leaveYes"]');
  if (await ok.count()) await ok.click();
  await expect.poll(() => e.p.evaluate(() => (window as any).__mj.view?.me ?? -1), { timeout: 30_000 }).toBeGreaterThanOrEqual(0);
  for (const j of [...others, e]) await j.ctx.close();
});

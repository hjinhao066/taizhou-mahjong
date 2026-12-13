// 老大 12-12（特洛伊提）：改名。游客点自己的名字（首页、房间页、牌桌名牌）改，全桌马上看到、刷新还在；
// 登录用户在「我的战绩」改账号名：被占、保留名拒，改完牌桌上用新名字
import { expect, test, type Browser, type Page } from '@playwright/test';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

async function guestJoin(browser: Browser, code: string, name: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.addInitScript((n) => { if (!localStorage.getItem('mj-name')) localStorage.setItem('mj-name', n); localStorage.setItem('mj-tut-off', '1'); }, name);
  await p.goto(`/?room=${code}&lang=zh`);
  await expect(p.locator('.seat-list, .hand')).toBeVisible();
  return { p, ctx };
}
async function openRoom(page: Page, name: string) {
  await page.goto('/?lang=zh');
  await page.evaluate((n) => localStorage.setItem('mj-name', n), name);
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  return page.evaluate(() => (window as any).__mj.view.code as string);
}
async function rename(page: Page, open: string, name: string) {
  await page.click(open);
  await expect(page.locator('.sheet.rename')).toBeVisible();
  await page.fill('#rn', name);
  await page.click('[data-act="renameGo"]');
}

test('游客：首页点名牌改名，刷新还在；保留名、冒充电脑拒', async ({ page }) => {
  await page.goto('/?lang=zh');
  await rename(page, '.home .plate.gname', '客服');
  await expect(page.locator('.sheet.rename .acct-err')).toHaveText('这个名字不能用，换一个');
  await page.fill('#rn', '阿福'); await page.click('[data-act="renameGo"]');
  await expect(page.locator('.sheet.rename .acct-err')).toHaveText('这个名字不能用，换一个');
  await page.fill('#rn', '小明同学'); await page.click('[data-act="renameGo"]');
  await expect(page.locator('.sheet.rename')).toHaveCount(0);
  await expect(page.locator('.home .plate.gname .nm')).toHaveText('小明同学');
  await page.reload();
  await expect(page.locator('.home .plate.gname .nm')).toHaveText('小明同学');
});

test('游客：房间页点名字改名、牌桌上点自己名牌改名，对家马上看到；被拒的名字不存', async ({ page, browser }) => {
  const code = await openRoom(page, 'Host');
  const g = await guestJoin(browser, code, 'Guest');
  // 房间页：点自己的名字
  await rename(page, '.seat-row .nmbtn', '客服');
  await expect(page.locator('.sheet.rename .acct-err')).toHaveText('这个名字不能用，换一个');
  expect(await page.evaluate(() => localStorage.getItem('mj-name'))).toBe('Host'); // dir3 C12：被拒不存
  await page.fill('#rn', '房主大人'); await page.click('[data-act="renameGo"]');
  await expect(page.locator('.sheet.rename')).toHaveCount(0);
  await expect(g.p.locator('.seat-row .who', { hasText: '房主大人' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('mj-name'))).toBe('房主大人');
  // 开局后在牌桌上点自己的名牌（局中改名只改显示）
  await page.click('[data-act="start"]');
  for (const p of [page, g.p]) await expect(p.locator('.hand .t').first()).toBeVisible();
  await rename(page, '.plate[data-seat="bottom"] .nmbtn', 'Ann');
  await expect(page.locator('.sheet.rename')).toHaveCount(0);
  await expect(g.p.locator('.plate .nm', { hasText: 'Ann' })).toBeVisible();
  // 刷新：名字还在
  await page.reload();
  await expect(page.locator('.plate[data-seat="bottom"] .nmbtn')).toContainText('Ann');
  await g.ctx.close();
});

test('登录用户：在「我的战绩」改账号名；被占（不分大小写）、保留名拒；改完牌桌上对家看到新名字', async ({ page, browser }) => {
  const reg = async (p: Page, name: string) => {
    await p.goto('/?lang=zh');
    await p.click('[data-act="acct"]');
    await p.click('[data-act="acctTab"][data-v="register"]');
    await p.fill('#an', name); await p.fill('#ap', 'secret12');
    await p.click('[data-act="acctGo"]');
    await expect(p.locator('.home .plate.acct .nm')).toHaveText(name);
  };
  // 每条用例换个假 IP，免得全量跑时撞注册限速（同 account.pw.ts）
  const ip = () => ({ 'CF-Connecting-IP': '10.8.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) });
  await page.setExtraHTTPHeaders(ip());
  const id = Date.now().toString(36).slice(-6);
  const ctxB = await browser.newContext({ extraHTTPHeaders: ip() });
  const pb = await ctxB.newPage();
  await reg(pb, 'Bee' + id);
  await reg(page, 'Ann' + id);
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code as string);
  const g = await guestJoin(browser, code, 'Guest');
  // 牌桌（房间页）点自己名字：登录用户打开「我的战绩」的改名
  await page.click('.seat-row .nmbtn');
  await expect(page.locator('.sheet.record #rn2')).toBeVisible();
  await page.fill('#rn2', 'BEE' + id); await page.click('[data-act="acctRename"]');
  await expect(page.locator('.sheet.record .acct-err')).toHaveText('这个名字已经有人用了');
  await page.fill('#rn2', 'admin'); await page.click('[data-act="acctRename"]');
  await expect(page.locator('.sheet.record .acct-err')).toHaveText('这个名字不能用，换一个');
  await page.fill('#rn2', 'Amy' + id); await page.click('[data-act="acctRename"]');
  await expect(page.locator('#me-t')).toContainText('Amy' + id);
  await expect(g.p.locator('.seat-row .who', { hasText: 'Amy' + id })).toBeVisible();
  // 刷新以后首页也是新名字
  await page.click('[data-act="closeOverlay"]');
  await page.goto('/?lang=zh');
  await expect(page.locator('.home .plate.acct .nm')).toHaveText('Amy' + id);
  await g.ctx.close(); await ctxB.close();
});

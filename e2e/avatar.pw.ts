// 换头像（老大 12-13）：首页、牌桌上点自己头像打开 28 宫格；游客存浏览器，登录的存账号；登录的能上传照片；观战没有入口
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  if (!process.env.E2E_URL) await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '10.8.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) });
});

const SHOTS = process.env.AVATAR_SHOTS;
// 一张 2×2 的小 PNG（够 createImageBitmap 读）
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

async function sheetOk(page: Page) {
  await expect(page.locator('.sheet.avsheet')).toBeVisible();
  const cells = page.locator('.avgrid .avc');
  expect(await cells.count()).toBeGreaterThanOrEqual(29); // 自动 + 28 个内置
  for (const b of await cells.evaluateAll((els) => els.slice(0, 6).map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height]))) {
    expect(b[0]).toBeGreaterThanOrEqual(44);
    expect(b[1]).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); // 没有横向溢出
  // 图都加载出来了
  await expect.poll(() => cells.locator('img').evaluateAll((els) => els.filter((e) => !(e as HTMLImageElement).complete || (e as HTMLImageElement).naturalWidth === 0).length), { timeout: 10_000 }).toBe(0);
}

test('游客：首页点头像选第 12 个，存在浏览器；进牌桌名牌就是它，点自己头像换成第 20 个，全桌状态跟着变', async ({ page }, info) => {
  await page.goto('/?lang=zh');
  await page.click('.home .avpick');
  await sheetOk(page);
  // 上传/登录那一行不用滚就看得到
  const foot = (await page.locator('.avfoot').boundingBox())!;
  expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sheet-home-${info.project.name}.png` });
  if (info.project.name === 'phone-portrait') return; // 竖屏进牌桌会先提示横过来，牌桌部分在横屏和桌面跑
  await page.click('.avc[data-v="p12"]');
  await expect(page.locator('.sheet.avsheet')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('mj-av'))).toBe('p12');
  await expect(page.locator('.home .avpick img')).toHaveAttribute('src', /avatar-12\.webp$/);
  await roomWithBots(page, 'zh');
  await expect(page.locator('.me .plate img.av')).toHaveAttribute('src', /avatar-12\.webp$/);
  await expect.poll(() => page.evaluate(() => { const v = (window as any).__mj.view; return v.seats[v.me].av; })).toBe('p12');
  await page.click('.me .plate .avme');
  await sheetOk(page);
  await expect(page.locator('.avc[data-v="p12"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('.avc[data-v="p20"]');
  await expect(page.locator('.me .plate img.av')).toHaveAttribute('src', /avatar-20\.webp$/);
  await expect.poll(() => page.evaluate(() => { const v = (window as any).__mj.view; return v.seats[v.me].av; })).toBe('p20');
  // 电脑的头像不和我选的撞
  const others = await page.locator('.opp .plate img.av').evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src));
  expect(others.some((s) => /avatar-20\.webp$/.test(s))).toBe(false);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/table-${info.project.name}.png` });
});

test('登录用户：上传照片（缩成 128px JPEG），头像换成自己那张；刷新后还在（存在账号里）', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '账号流程和尺寸无关，桌面跑一遍');
  await page.goto('/?lang=zh');
  const name = 'A' + Date.now().toString(36).slice(-8);
  await page.click('[data-act="acct"]');
  await page.click('[data-act="acctTab"][data-v="register"]');
  await page.fill('#an', name);
  await page.fill('#ap', 'secret12');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.home .plate.acct')).toBeVisible();
  await page.click('.home .avpick');
  await expect(page.locator('.avup')).toBeVisible();
  const [resp] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/auth/avatarImg')),
    page.setInputFiles('#avfile', { name: 'me.png', mimeType: 'image/png', buffer: PNG }),
  ]);
  expect(resp.status()).toBe(200);
  expect(resp.request().headers()['content-type']).toBe('image/jpeg');
  await expect(page.locator('.home .avpick img')).toHaveAttribute('src', /\/api\/av\/\d+\?v=1$/);
  await expect.poll(() => page.locator('.home .avpick img').evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(128);
  await page.reload();
  await expect(page.locator('.home .avpick img')).toHaveAttribute('src', /\/api\/av\/\d+\?v=1$/);
  // 宫格里多了「我上传的」，选中状态
  await page.click('.home .avpick');
  await expect(page.locator('.avc.on img')).toHaveAttribute('src', /\/api\/av\/\d+\?v=1$/);
  // 不是图片的文件：提示，不换
  await page.setInputFiles('#avfile', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('#toast.on')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sheet-upload-${info.project.name}.png` });
});

// 复审 24-1：在房间里刷新（刷新按钮、主屏幕应用自动更新、点邀请链接进来）不能把上传的照片冲成空的
test('登录用户上传照片后建房，在房间里刷新：座位上还是自己那张照片', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '账号流程和尺寸无关，桌面跑一遍');
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-tut-off', '1'));
  const name = 'R' + Date.now().toString(36).slice(-8);
  await page.click('[data-act="acct"]');
  await page.click('[data-act="acctTab"][data-v="register"]');
  await page.fill('#an', name);
  await page.fill('#ap', 'secret12');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.home .plate.acct')).toBeVisible();
  await page.click('.home .avpick');
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/auth/avatarImg')),
    page.setInputFiles('#avfile', { name: 'me.png', mimeType: 'image/png', buffer: PNG }),
  ]);
  await page.keyboard.press('Escape');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const myAv = () => page.evaluate(() => { const v = (window as any).__mj?.view; return v && v.me >= 0 ? (v.seats[v.me]?.av ?? '') : null; });
  await expect.poll(myAv).toMatch(/^u\d+v1$/);
  await page.reload();
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.waitForTimeout(1500); // 等登录状态问回来、头像同步发完
  await expect.poll(myAv).toMatch(/^u\d+v1$/);
});

test('游客没有上传入口，只有一句「登录后可以上传」；观战的人点自己的头像没有入口', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑一次');
  await page.goto('/?lang=en');
  await page.click('.home .avpick');
  await expect(page.locator('.avup')).toHaveCount(0);
  await expect(page.locator('.avnote')).toHaveText('Log in to upload your own photo');
  expect(await page.locator('.sheet.avsheet').innerText()).not.toMatch(/[㐀-鿿]/);
  await page.click('[data-act="closeOverlay"]');
  await roomWithBots(page, 'en');
  const code = await page.evaluate(() => (window as any).__mj.view.code);
  const ctx = await browser.newContext();
  const w = await ctx.newPage();
  await w.goto(`/?room=${code}&watch=1&lang=en`);
  await expect(w.locator('.plate').first()).toBeVisible();
  await expect(w.locator('[data-act="avatarOpen"]')).toHaveCount(0);
  await ctx.close();
});

// 隐藏的访问和游玩统计（老大 12-13，包 D）：页面发心跳、管理页要口令、没有入口链接
// 本地跑：playwright.config 的 wrangler dev 带测试用的 ADMIN_PASS=e2e-admin-pass、IP_SALT（线上用 wrangler secret）
import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });
test.skip(!!process.env.E2E_URL && !/127\.0\.0\.1|localhost/.test(process.env.E2E_URL), '管理口令是本地测试值，线上不跑');

test('进来就记一次会话；打完牌关页面那拍带上打牌时长；管理页看得到这个访客、能导出 CSV', async ({ page, browser }) => {
  const beats: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/visit')) beats.push(r.postData() ?? ''); });
  await roomWithBots(page, 'zh', 'St');
  await expect.poll(() => beats.length).toBeGreaterThan(0); // 会话开始
  const first = JSON.parse(beats[0]);
  expect(first).toMatchObject({ v: expect.stringMatching(/^[A-Za-z0-9_-]{8,40}$/), s: expect.any(String), end: false });
  await page.waitForTimeout(4000);
  // 页面里什么都不显示：没有统计字样、没有去管理页的链接
  expect(await page.content()).not.toContain('/admin');
  await page.evaluate(() => (window as any).__mjStats.send(true, true)); // 关页面那拍（sendBeacon）
  await expect.poll(() => beats.some((b) => JSON.parse(b).end === true)).toBe(true);
  const vid = first.v as string;
  // 管理页：没口令只有登录框
  const admin = await browser.newPage();
  await admin.goto('/admin/stats');
  await expect(admin.locator('input[name="p"]')).toBeVisible();
  expect(await admin.content()).not.toContain(vid.slice(0, 10));
  expect((await admin.request.get('/admin/stats.csv')).status()).toBe(401);
  // 口令错
  await admin.fill('input[name="p"]', 'nope');
  await admin.click('button[type="submit"]');
  await expect(admin.locator('.err')).toHaveText('口令不对');
  // 口令对：看得到今天的访客、这个访客那一行有打牌时长
  await admin.fill('input[name="p"]', 'e2e-admin-pass');
  await admin.click('button[type="submit"]');
  await expect(admin.locator('h2', { hasText: '访客明细' })).toBeVisible();
  const row = admin.locator('tr', { has: admin.locator(`code:text-is("${vid.slice(0, 10)}")`) });
  await expect(row).toHaveCount(1);
  const cells = await row.locator('td').allInnerTexts();
  expect(cells[5]).toMatch(/秒|分/); // 总打牌
  expect(cells[5]).not.toBe('0 秒');
  // CSV：带这个访客
  const c = await admin.request.get('/admin/stats.csv');
  expect(c.status()).toBe(200);
  expect(await c.text()).toContain(vid);
  await admin.close();
});

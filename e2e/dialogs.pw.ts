// 老大 12-12（Windows 笔记本）：弹窗往下滚以后关闭叉跟着滚没了。标题栏连同关闭叉钉在弹窗顶部；点遮罩关、Esc 关、点里面不关
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '在 1280×577（1366×768 笔记本）里跑');
  await page.setViewportSize({ width: 1280, height: 577 });
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

/** 滚到底，叉还在屏幕里、能点；点里面不关；点遮罩关；Esc 关 */
async function check(page: Page, open: () => Promise<void>, sheet: string, closeSel: string, scroller = sheet, mustScroll = false) {
  await open();
  await expect(page.locator(sheet)).toBeVisible();
  const scrolled = await page.locator(scroller).evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop; });
  if (mustScroll) expect(scrolled, '内容够长、能往下滚').toBeGreaterThan(0);
  const x = page.locator(`${sheet} ${closeSel}`).first();
  await expect(x).toBeInViewport({ ratio: 1 });
  const b = (await x.boundingBox())!;
  const hit = await page.evaluate(([cx, cy]) => !!document.elementFromPoint(cx, cy)?.closest('[data-act]'), [b.x + b.width / 2, b.y + b.height / 2]);
  expect(hit, '叉没被内容盖住').toBe(true);
  await x.click();
  await expect(page.locator(sheet)).toHaveCount(0);
  // 点弹窗里面（正文）：不关
  await open();
  const sb = (await page.locator(sheet).boundingBox())!;
  await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height - 12);
  await expect(page.locator(sheet)).toBeVisible();
  // 点遮罩：关
  await page.mouse.click(8, 300);
  await expect(page.locator(sheet)).toHaveCount(0);
  // Esc：关
  await open();
  await page.keyboard.press('Escape');
  await expect(page.locator(sheet)).toHaveCount(0);
}

test('规则和算分（首页、牌桌里）', async ({ page }) => {
  await page.goto('/?lang=zh');
  await check(page, () => page.click('.home .bar [data-act="rules"]'), '.sheet.rules', '[data-act="closeOverlay"]', '.sheet.rules', true);
  await roomWithBots(page, 'zh');
  await check(page, () => page.click('.icons [data-act="rules"]'), '.sheet.rules', '[data-act="closeOverlay"]', '.sheet.rules', true);
});

test('新手教程', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 420 });
  await page.goto('/?lang=zh');
  // 首页多了「第一次玩？」卡片，也有「看完整规则」「开始教程」，这里点顶栏的规则、规则页里的教程
  const open = async () => { await page.click('.home .bar [data-act="rules"]'); await page.click('.sheet.rules [data-act="tutOpen"]'); };
  await check(page, open, '.sheet.tut', '[data-act="tutClose"]', '.sheet.tut .tut-body');
});

test('登录、我的战绩', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 420 });
  // 换个假 IP，全量跑时不撞注册限速（同 account.pw.ts）
  if (!process.env.E2E_URL) await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '10.7.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) });
  await page.goto('/?lang=zh');
  await check(page, () => page.click('[data-act="acct"]'), '.sheet.acct', '[data-act="closeOverlay"]');
  const name = 'D' + Date.now().toString(36).slice(-8);
  await page.click('[data-act="acct"]');
  await page.click('[data-act="acctTab"][data-v="register"]');
  await page.fill('#an', name); await page.fill('#ap', 'secret12');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.home .plate.acct .nm')).toHaveText(name);
  const open = async () => { await page.click('.home .plate.acct'); await page.click('[data-act="pwToggle"]'); };
  await check(page, open, '.sheet.record', '[data-act="closeOverlay"]', '.sheet.record', true);
});

test('设置（牌桌里）', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 420 });
  await roomWithBots(page, 'zh');
  await check(page, () => page.click('.icons [data-act="settings"]'), '.set-panel', '[data-act="closeOverlay"]');
});

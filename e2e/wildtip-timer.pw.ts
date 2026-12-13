// 开局「本局得（赖子）」提示改成屏幕正中的弹窗，5 秒后自己消失（老大 12-13）：
// 底部一条 5 秒倒计时进度条；iPad 接了触控板（有悬停）、点过勾选框（焦点留在里面）也照样到点就收，不无限延期。
import { expect, test, type Page } from '@playwright/test';

async function startHand(page: Page) {
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Tm'));
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  const vp = page.viewportSize();
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  const tip = page.locator('.wildtip');
  await expect(tip).toBeVisible({ timeout: 8000 });
  return { tip, shownAt: Number(await tip.getAttribute('data-at')) };
}

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });

test('开局提示是屏幕正中的弹窗，带 5 秒倒计时进度条，5 秒后自己消失', async ({ page }) => {
  const { tip, shownAt } = await startHand(page);
  const vp = page.viewportSize()!;
  // 正中：水平居中，垂直方向在屏幕中间一带
  const b = (await tip.boundingBox())!;
  expect(Math.abs(b.x + b.width / 2 - vp.width / 2)).toBeLessThanOrEqual(2);
  expect(b.y).toBeGreaterThan(0);
  expect(b.y + b.height).toBeLessThan(vp.height);
  expect(Math.abs(b.y + b.height / 2 - vp.height / 2)).toBeLessThan(vp.height * 0.2);
  // 牌面放大
  const tw = await tip.locator('.wt-tile .t').evaluate((e) => e.getBoundingClientRect().width);
  expect(tw).toBeGreaterThanOrEqual(52);
  // 底部倒计时进度条：在卡片底边，宽度随时间变短
  const bar = tip.locator('.wt-bar i');
  await expect(bar).toHaveCount(1);
  const bb = (await tip.locator('.wt-bar').boundingBox())!;
  expect(b.y + b.height - (bb.y + bb.height)).toBeLessThanOrEqual(2);
  const w1 = await bar.evaluate((e) => e.getBoundingClientRect().width);
  await page.waitForTimeout(1200);
  const w2 = await bar.evaluate((e) => e.getBoundingClientRect().width);
  expect(w2).toBeLessThan(w1);
  // 4 秒时还在，6.5 秒内没了
  const left = 4000 - (Date.now() - shownAt);
  if (left > 0) { await page.waitForTimeout(left); expect(await tip.count()).toBe(1); }
  await expect(tip).toHaveCount(0, { timeout: Math.max(500, 6500 - (Date.now() - shownAt)) });
});

test('iPad 尺寸、有触控板（能悬停）：点过勾选框但没勾上，焦点留在里面、指针停在上面，5 秒后也会消失', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'iPad 尺寸自己开上下文，只在 desktop 跑一次');
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  const { tip, shownAt } = await startHand(page);
  expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true);
  const box = tip.locator('[data-wildtip-off]');
  await box.click(); // 勾上
  await box.click(); // 又取消
  await expect(box).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('mj-wildtip-off'))).toBeNull();
  // 焦点在勾选框上、指针停在勾选框上
  expect(await tip.evaluate((e) => e.matches(':focus-within'))).toBe(true);
  expect(await tip.evaluate((e) => e.matches(':hover'))).toBe(true);
  await expect(tip).toHaveCount(0, { timeout: Math.max(500, 6500 - (Date.now() - shownAt)) });
  // 触屏：点一下勾选框又点掉，一样到点就收
  await ctx.close();
  const ctx2 = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, baseURL: info.project.use.baseURL });
  const p2 = await ctx2.newPage();
  await p2.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  const s2 = await startHand(p2);
  const box2 = s2.tip.locator('[data-wildtip-off]');
  await box2.tap();
  await box2.tap();
  await expect(box2).not.toBeChecked();
  await box2.focus();
  await expect(s2.tip).toHaveCount(0, { timeout: Math.max(500, 6500 - (Date.now() - s2.shownAt)) });
  await ctx2.close();
});

test('勾了「以后不再提示」：0.8 秒左右收起，进度条从当前长度接着走完、不跳回满格', async ({ page }) => {
  const { tip } = await startHand(page);
  await page.waitForTimeout(1500);
  const full = await tip.locator('.wt-bar').evaluate((e) => e.getBoundingClientRect().width);
  await tip.locator('[data-wildtip-off]').check();
  const w = await tip.locator('.wt-bar i').evaluate((e) => e.getBoundingClientRect().width);
  expect(w).toBeLessThan(full * 0.85);
  const at = Date.now();
  await expect(tip).toHaveCount(0, { timeout: 2000 });
  expect(Date.now() - at).toBeLessThan(2000);
  expect(await page.evaluate(() => localStorage.getItem('mj-wildtip-off'))).toBe('1');
});

test('减少动态效果：进度条不动画，直接写剩余秒数', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { tip } = await startHand(page);
  expect(await tip.locator('.wt-bar i').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  const txt = tip.locator('.wt-left');
  await expect(txt).toBeVisible();
  await expect(txt).toHaveText(/^[1-5] 秒后自动关闭$/);
  const n1 = Number((await txt.textContent())!.trim()[0]);
  await page.waitForTimeout(1300);
  const n2 = Number((await txt.textContent())!.trim()[0]);
  expect(n2).toBeLessThan(n1);
});

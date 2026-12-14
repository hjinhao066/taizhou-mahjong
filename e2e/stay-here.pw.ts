// 规则会话 12-14：单人房第一局开局前，自己的座位上有「留在这 / Stay」（英文用 Stay：Stay here 在 320、375 宽会把这一行挤成两行），点了算选定，开局不随机座位；
// 样式和别的座位上的「坐这里」一致；点过以后变成「已选定」小标记；两个真人的房间不显示（留不留都不随机，按钮没用）
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-name', 'Solo'); });
});

const L = { zh: { stay: '留在这', set: '已选定' }, en: { stay: 'Stay', set: 'Seat set' } } as const;

for (const lang of ['zh', 'en'] as const) {
  test(`${lang}：自己的座位有「${L[lang].stay}」，和「坐这里」同款同高，点了变「${L[lang].set}」`, async ({ page }) => {
    await page.goto(`/?lang=${lang}`);
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    const stay = page.locator('.seat-row.mine [data-act="sit"]');
    await expect(stay).toHaveText(L[lang].stay);
    const other = page.locator('.seat-row.empty [data-act="sit"]').first();
    const [a, b] = await Promise.all([stay.boundingBox(), other.boundingBox()]);
    expect(Math.abs(a!.height - b!.height)).toBeLessThan(1);
    expect(await stay.getAttribute('class')).toBe(await other.getAttribute('class'));
    // 按钮整个在自己这一行里、不撑出屏幕
    const row = await page.locator('.seat-row.mine').boundingBox();
    expect(a!.x + a!.width).toBeLessThanOrEqual(row!.x + row!.width + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // 不折行：我这一行和空位那几行一样高（320–440 宽、长名字都算，下面另测）
    const hs = await page.evaluate(() => [...document.querySelectorAll('.seat-row')].map((r) => Math.round(r.getBoundingClientRect().height)));
    expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
    await stay.click();
    await expect(page.locator('.seat-row.mine .tag', { hasText: L[lang].set })).toBeVisible();
    await expect(stay).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__mj.view.me)).toBe(0);
  });
}

for (const w of [320, 375]) {
  test(`${w} 宽、英文、长名字：「Stay」不把我这一行挤成两行`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '这里自己设宽度');
    await page.setViewportSize({ width: w, height: 640 });
    await page.addInitScript(() => localStorage.setItem('mj-name', 'Solo Player'));
    await page.goto('/?lang=en');
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-row.mine [data-act="sit"]')).toHaveText('Stay');
    const hs = await page.evaluate(() => [...document.querySelectorAll('.seat-row')].map((r) => Math.round(r.getBoundingClientRect().height)));
    expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('点了「留在这」再开局：6 次都留在东位（不随机）', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '服务端逻辑，桌面跑一遍就够');
  test.setTimeout(180_000);
  for (let i = 0; i < 6; i++) {
    await page.goto('/?lang=zh');
    await page.click('[data-act="quick"]');
    await page.click('.seat-row.mine [data-act="sit"]');
    await expect(page.locator('.seat-row.mine .tag', { hasText: L.zh.set })).toBeVisible();
    await page.click('[data-act="start"]');
    await expect(page.locator('.hand .t').first()).toBeVisible();
    expect(await page.evaluate(() => (window as any).__mj.view.me)).toBe(0);
  }
});

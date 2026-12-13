// 老大 12-13：规则页、房间页、结算页、设置页的文字对比度都要过 WCAG AA（正文 4.5:1、大字 3:1），过不了 e2e 就失败
import { expect, test, type Page } from '@playwright/test';
import { contrastIssues } from './contrast';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });

const fmt = (b: Awaited<ReturnType<typeof contrastIssues>>) => b.map((x) => `${x.ratio}<${x.need} ${x.sel} 「${x.text}」 ${x.fg} on ${x.bg}`).join('\n');

async function check(page: Page, root: string, what: string) {
  await page.waitForTimeout(400); // 入场动画走完
  const bad = await contrastIssues(page, root);
  expect.soft(bad, `${what} 对比度不达标：\n${fmt(bad)}`).toEqual([]);
}

for (const lang of ['zh', 'en'] as const) {
  test(`对比度 AA：房间页、规则页、设置页、结算页（${lang}）`, async ({ page }) => {
    test.setTimeout(200_000);
    await page.goto(`/?lang=${lang}`);
    await page.evaluate(() => localStorage.setItem('mj-name', 'Ct'));
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    await check(page, '.sheet.lobby', '房间页');
    await page.click('.sheet.lobby [data-act="rules"]');
    await expect(page.locator('.sheet.rules')).toBeVisible();
    await check(page, '.sheet.rules', '规则页');
    await page.click('.sheet.rules [data-act="closeOverlay"]');
    await page.click('[data-act="start"]');
    const vp = page.viewportSize()!;
    if (vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
    await expect(page.locator('.hand .t').first()).toBeVisible();
    await page.locator('.top [data-act="settings"]').click();
    await expect(page.locator('.set-panel')).toBeVisible();
    await check(page, '.set-panel', '设置页');
    await page.locator('.top [data-act="settings"]').click();
    // 托管打完这一局看结算页
    await page.evaluate(() => (document.querySelector('[data-act="autoOn"]') as HTMLElement).click()); // 竖屏顶栏收起了托管按钮
    await expect(page.locator('.sheet.settle')).toBeVisible({ timeout: 180_000 });
    await page.waitForTimeout(1500);
    await check(page, '.sheet.settle', '结算页');
  });
}

test('对比度 AA：教程、登录 / 注册弹窗', async ({ page }) => {
  await page.goto('/?lang=zh');
  await page.click('.home .bar [data-act="rules"]');
  await page.click('.sheet.rules [data-act="tutOpen"]');
  await expect(page.locator('.sheet.tut')).toBeVisible();
  await check(page, '.sheet.tut', '教程');
  await page.goto('/?lang=zh');
  await page.click('.home .acct-in');
  await expect(page.locator('.sheet.acct')).toBeVisible();
  await check(page, '.sheet.acct', '登录 / 注册');
});

// 老大 12-13：首页右上角顶栏（规则书、English、刷新）和名牌，在灯笼、晚霞那种亮图上也要看得清。
// 背景图按最亮、最暗两种都算；图标没有文字，单独量图标颜色对按钮底色（叠在白、黑上都要 ≥ 4.5:1）
for (const lang of ['zh', 'en'] as const) {
  test(`对比度 AA：首页顶栏按钮和名牌（${lang}）`, async ({ page }) => {
    await page.goto(`/?lang=${lang}`);
    await page.evaluate(() => localStorage.setItem('mj-name', 'mike'));
    await page.reload();
    await expect(page.locator('.home .bar .ib').first()).toBeVisible();
    const bad = await contrastIssues(page, '.home .bar', true);
    expect.soft(bad, `首页顶栏文字对比度不达标：\n${fmt(bad)}`).toEqual([]);
    const icons = await page.locator('.home .bar .ib').evaluateAll((els) => els.map((el) => {
      const p = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
      const bg = p(getComputedStyle(el, '::before').backgroundColor);
      const svg = el.querySelector('svg');
      const fg = p(getComputedStyle(svg ?? el).color);
      const a = bg[3] ?? 1;
      const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      const ratio = (x: number[], y: number[]) => { const l1 = lum(x), l2 = lum(y); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
      const worst = Math.min(...[255, 0].map((u) => ratio(fg, bg.slice(0, 3).map((c) => c * a + u * (1 - a))))) ;
      return { label: el.getAttribute('aria-label'), worst: Math.round(worst * 100) / 100, stroke: svg ? getComputedStyle(svg).strokeWidth : '' };
    }));
    for (const x of icons) {
      expect.soft(x.worst, `${x.label} 图标对比度`).toBeGreaterThanOrEqual(4.5);
      if (x.stroke) expect.soft(parseFloat(x.stroke), `${x.label} 图标线宽`).toBeGreaterThanOrEqual(2);
    }
  });
}

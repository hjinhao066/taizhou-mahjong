// 老大 12-13：名牌上的白板数原来是一个 12px 的小牌图标加「×1」，看不出是什么。
// 改成看得清的小白板牌面加数字，0 张时淡化；悬停 / 长按显示「已亮白板 1 张（+4 胡 +1 番）」，英文 "White Dragon ×1 (flower)"
import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });

for (const lang of ['zh', 'en'] as const) {
  test(`名牌白板数：牌面看得清、0 张淡化、说明文字（${lang}）`, async ({ page }, info) => {
    await roomWithBots(page, lang);
    const chips = page.locator('.fl[data-tip]'); // 三家在名牌里，自己的在手牌旁边
    await expect(chips).toHaveCount(4);
    const st = await page.evaluate(() => { const v = (window as any).__mj.view; return { kind: v.game.flowerKind, n: v.game.players.map((p: any) => p.flowers.length), me: v.me }; });
    const nm = lang === 'zh' ? (st.kind === 31 ? '红中' : '白板') : (st.kind === 31 ? 'Red Dragon' : 'White Dragon');
    for (let i = 0; i < 4; i++) {
      const c = chips.nth(i);
      const tip = (await c.getAttribute('data-tip'))!;
      const n = Number(tip.match(/\d+/)![0]);
      expect(tip).toBe(lang === 'zh' ? (n ? `已亮${nm} ${n} 张（+${n * 4} 胡 +${n} 番）` : `已亮${nm} 0 张`) : `${nm} ×${n} (flower)`);
      await expect(c).toHaveAttribute('title', tip);
      await expect(c).toHaveAttribute('aria-label', tip);
      const w = await c.locator('.t').evaluate((e) => e.getBoundingClientRect().width);
      expect(w, '白板牌面要看得清').toBeGreaterThanOrEqual(15);
      const op = await c.evaluate((e) => Number(getComputedStyle(e).opacity));
      if (n) expect(op).toBeGreaterThan(0.9); else expect(op).toBeLessThanOrEqual(0.5);
    }
    await page.screenshot({ path: info.outputPath('chips.png') });
    // 白板数都在屏幕里、牌上不贴英文角标
    await expect(page.locator('.fl .t .tl:visible')).toHaveCount(0);
    for (const b of await chips.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }))) {
      expect(b.l).toBeGreaterThanOrEqual(0); expect(b.r).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
    }
    // 触屏长按冒说明
    if (info.project.name !== 'desktop') {
      const c = chips.first();
      await c.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true });
      await page.waitForTimeout(700);
      await expect(page.locator('.tname')).toHaveText((await c.getAttribute('data-tip'))!);
      await c.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
    }
    // 设置里能重新打开开局提示，写明管的是什么
    await page.locator('.top [data-act="settings"]').click();
    await expect(page.locator('.set-panel [data-wildtip-on]')).toBeVisible();
    await expect(page.locator('.set-panel')).toContainText(lang === 'zh' ? '开局提示' : 'Round start');
    await expect(page.locator('.set-panel label:has([data-wildtip-on])')).toContainText(lang === 'zh' ? '白板' : 'White Dragon');
  });
}

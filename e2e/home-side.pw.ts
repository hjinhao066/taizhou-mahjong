// 首页「开始游戏」旁边的切语言、看规则两个按钮（老大 12-13）：
// 宽屏和主按钮同一行同高；放不下就挪到主按钮下面，两个各占一半、和主按钮同宽；都不出屏、可点 ≥44px、字对比度 ≥4.5:1。
// 语言按钮写要切到的语言（中文界面 English、英文界面「中文」），点了即时切换并记住；规则按钮打开规则窗口，关掉回首页。麻将、斗地主都有。
import { expect, test, type Page } from '@playwright/test';
import { contrastIssues } from './contrast';

const SIZES: [string, number, number, boolean][] = [
  ['320 竖屏', 320, 568, true],
  ['390 竖屏', 390, 844, true],
  ['小手机横屏', 568, 320, true],
  ['手机横屏', 844, 390, true],
  ['iPad 竖屏', 820, 1180, true],
  ['1440 桌面', 1440, 900, false],
  ['1920 桌面', 1920, 1080, false],
];
const GAMES: [string, string][] = [['麻将', '/'], ['斗地主', '/ddz']];

async function measure(page: Page) {
  return page.evaluate(() => {
    const r = (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    return { go: r('.home .go'), lang: r('.home [data-act="homeLang"]'), rules: r('.home [data-act="homeRules"]'), W: innerWidth, H: innerHeight,
      langText: document.querySelector('.home [data-act="homeLang"]')!.textContent!.trim(), htmlLang: document.documentElement.lang };
  });
}

for (const [label, width, height, touch] of SIZES) {
  test(`首页两个按钮 ${label} ${width}×${height}：同行同高或挪到下面各占一半，不出屏、够大、看得清`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    await ctx.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
    const page = await ctx.newPage();
    for (const [game, path] of GAMES) for (const lang of ['zh', 'en'] as const) {
      const tag = `${game} ${lang} ${width}×${height}`;
      await page.goto(`${path}?lang=${lang}`);
      await expect(page.locator('.home [data-act="homeRules"]')).toBeVisible();
      const m = await measure(page);
      expect(m.langText, tag).toBe(lang === 'zh' ? 'English' : '中文');
      for (const [k, b] of [['go', m.go], ['lang', m.lang], ['rules', m.rules]] as const) {
        expect(b.x >= 0 && b.r <= m.W + 0.5 && b.y >= 0 && b.b <= m.H + 0.5, `${tag} ${k} 在屏内 ${JSON.stringify(b)}`).toBe(true);
        expect(b.h, `${tag} ${k} 高`).toBeGreaterThanOrEqual(44);
        expect(b.w, `${tag} ${k} 宽`).toBeGreaterThanOrEqual(44);
      }
      expect(Math.abs(m.lang.h - m.go.h), `${tag} 和主按钮同高`).toBeLessThan(1);
      expect(Math.abs(m.rules.h - m.go.h), `${tag} 两个按钮同高`).toBeLessThan(1);
      const sameRow = Math.abs(m.lang.y - m.go.y) < 1;
      if (sameRow) {
        expect(m.lang.x, `${tag} 在主按钮右边`).toBeGreaterThan(m.go.r);
        expect(Math.abs(m.rules.y - m.go.y), tag).toBeLessThan(1);
        expect(m.go.w, `${tag} 主按钮最宽`).toBeGreaterThan(m.lang.w);
      } else {
        expect(m.lang.y, `${tag} 挪到主按钮下面`).toBeGreaterThan(m.go.b);
        expect(Math.abs(m.lang.x - m.go.x), `${tag} 左边对齐`).toBeLessThan(1);
        expect(Math.abs(m.rules.r - m.go.r), `${tag} 右边对齐`).toBeLessThan(1);
        expect(Math.abs(m.lang.w - m.rules.w), `${tag} 各占一半`).toBeLessThan(1);
      }
      // 宽屏（≥1024）要并排；字没被截断
      if (width >= 1024) expect(sameRow, `${tag} 宽屏同一行`).toBe(true);
      expect(await page.evaluate(() => [...document.querySelectorAll('.home .side-b span')].every((s) => s.scrollWidth <= s.clientWidth + 1)), `${tag} 字不截断`).toBe(true);
      const bad = await contrastIssues(page, '.home .side');
      expect(bad.filter((x) => x.ratio < 4.5), `${tag} 对比度`).toEqual([]);
    }
    await ctx.close();
  });
}

for (const [game, path] of GAMES) {
  test(`${game}首页：点语言按钮即时切换、刷新后还记得；点规则按钮弹规则窗，关掉回首页`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
    await page.goto(path);
    const zh = (await page.evaluate(() => document.documentElement.lang)).startsWith('zh');
    const btn = page.locator('.home [data-act="homeLang"]');
    await expect(btn).toHaveText(zh ? 'English' : '中文');
    await btn.click();
    await expect(page.locator('html')).toHaveAttribute('lang', zh ? 'en' : /^zh/);
    await expect(btn).toHaveText(zh ? '中文' : 'English');
    await expect(btn).toBeFocused();
    if (zh) { // 英文首页：唯一允许的中文是语言按钮上的「中文」（和顶栏语言按钮一样例外）
      const left = await page.evaluate(() => { const h = document.querySelector('.home')!.cloneNode(true) as HTMLElement; h.querySelectorAll('[data-act="homeLang"] span, .ib.lang span').forEach((e) => e.remove()); return h.textContent!.match(/[\u4e00-\u9fff]+/g); });
      expect(left).toBeNull();
    }
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', zh ? 'en' : /^zh/);
    // 切回来，规则按钮
    await btn.click();
    await expect(page.locator('html')).toHaveAttribute('lang', zh ? /^zh/ : 'en');
    await page.locator('.home [data-act="homeRules"]').click();
    const sheet = page.locator('.sheet.rules');
    await expect(sheet).toBeVisible();
    await sheet.locator('[data-act="closeOverlay"]').first().click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.home [data-act="quick"]')).toBeVisible();
    await expect(page.locator('.home [data-act="homeRules"]')).toBeFocused();
  });
}

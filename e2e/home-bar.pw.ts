// 复审 24-2：首页顶栏（头像、名字、登录、规则、语言、刷新）在 320–640 宽都不出屏、不折行，按钮不小于 44px
import { expect, test } from '@playwright/test';

for (const lang of ['zh', 'en'] as const) {
  test(`首页顶栏 320–640 宽放得下（${lang}）`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
    for (const name of [lang === 'zh' ? '玩家123' : 'Player 123', lang === 'zh' ? '一个特别长的名字啊啊' : 'AVeryLongPlayerName']) {
      for (const w of [320, 360, 375, 390, 414, 440, 500, 560, 640]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 700 : 360 }, hasTouch: true });
        await ctx.addInitScript(([n]) => { localStorage.setItem('mj-name', n); localStorage.setItem('mj-tut-off', '1'); }, [name]);
        const p = await ctx.newPage();
        await p.goto(`/?lang=${lang}`);
        await expect(p.locator('.home .bar .avpick')).toBeVisible();
        const items = await p.evaluate(() => [...document.querySelectorAll('.home .bar > *')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => {
          const q = e.getBoundingClientRect();
          return { c: e.className, l: q.left, r: q.right, w: q.width, h: q.height, wrap: e.scrollHeight > e.clientHeight + 2 };
        }));
        for (const x of items) {
          const tag = `${name} ${w}px ${x.c}`;
          expect(x.l >= 0 && x.r <= w + 0.5, `${tag} 出屏 ${x.l}-${x.r}`).toBe(true);
          expect(x.h, `${tag} 高`).toBeGreaterThanOrEqual(40);
          expect(x.wrap, `${tag} 折行`).toBe(false);
          if (!/plate|acct-in/.test(x.c)) expect(x.w, `${tag} 宽`).toBeGreaterThanOrEqual(44);
        }
        await ctx.close();
      }
    }
  });
}

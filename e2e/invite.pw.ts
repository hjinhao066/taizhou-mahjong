// 老大 12-13：朋友点开邀请链接，房主这边要马上看到。index.html 里一落地就连 WebSocket（和 app.js 下载并行），
// 不用点按钮；没存名字的用默认「玩家123 / Player 123」；房间不存在、局中/坐满有明确提示
import { expect, test, type Browser } from '@playwright/test';

test.beforeEach(async ({}, info) => { test.skip(info.project.name !== 'desktop', '只在桌面跑（两个浏览器）'); });

async function host(browser: Browser, lang: string) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-name', 'Host'); });
  await p.goto(`/?lang=${lang}`);
  await p.click('[data-act="quick"]');
  await expect(p.locator('.seat-list')).toBeVisible();
  return { p, ctx, code: await p.evaluate(() => (window as any).__mj.view.code as string) };
}
async function guest(browser: Browser) {
  const ctx = await browser.newContext(); // 新浏览器：没存名字、没存 pid
  const p = await ctx.newPage();
  await p.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  return { p, ctx };
}

for (const lang of ['zh', 'en'] as const) {
  test(`打开邀请链接：不用点按钮，房主 2 秒内看到（${lang}）`, async ({ browser }) => {
    const A = await host(browser, lang);
    const B = await guest(browser);
    const t0 = Date.now();
    await B.p.goto(`/?room=${A.code}&lang=${lang}`, { waitUntil: 'commit' });
    const def = lang === 'zh' ? /玩家\d{3}/ : /Player \d{3}/;
    await expect(A.p.locator('.seat-list')).toContainText(def, { timeout: 2000 });
    expect(Date.now() - t0).toBeLessThan(2000);
    // B 那边正常进房，名字就是默认名，能改
    await expect(B.p.locator('.seat-row.mine')).toContainText(def);
    const name = await B.p.evaluate(() => localStorage.getItem('mj-name'));
    await expect(A.p.locator('.seat-list')).toContainText(name!);
    await expect(B.p.locator('.seat-row.mine [data-act="renameOpen"]').first()).toBeVisible();
    await A.ctx.close(); await B.ctx.close();
  });
}

test('房间不存在：明确提示；局中进来：观战排队并提示下一局入座', async ({ browser }) => {
  const B = await guest(browser);
  await B.p.goto('/?room=98765&lang=zh');
  await expect(B.p.locator('#toast')).toContainText('房间不存在');
  await expect(B.p.locator('.home')).toBeVisible();
  const A = await host(browser, 'zh');
  await A.p.click('[data-act="start"]');
  await expect(A.p.locator('.hand .t').first()).toBeVisible();
  const C = await guest(browser);
  await C.p.goto(`/?room=${A.code}&lang=zh`);
  await expect(C.p.getByText('这局打完你就入座')).toBeVisible();
  await A.ctx.close(); await B.ctx.close(); await C.ctx.close();
});

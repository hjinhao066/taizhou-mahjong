// 12-13 线上 -34：390 竖屏英文「Your turn: double-tap a tile…」提示条压住聊天按钮和自己的名牌（点不到）；
// 左右两家名字被裁成「Xiac」「h Fu」，没有省略号。
// 这里在 320/390 竖屏、手机横屏、桌面，中英文都量：提示条不压任何可点的东西和名牌；聊天按钮点得到；侧边名字要么完整、要么带省略号。
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-wildtip-off', '1'); });
});

/** 提示条压到的东西（名牌、按钮、可点的、听牌条；手牌另算：提示条本来就在手牌上方） */
async function hintOverlaps(page: Page) {
  return page.evaluate(() => {
    const h = document.querySelector('.scene > .hint');
    if (!h) return ['没有提示条'];
    const hr = h.getBoundingClientRect();
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('.scene .plate, .scene button, .scene [data-act], .scene > .ting, .hand .t')) {
      if (h.contains(e) || e.offsetParent === null) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || r.width * r.height > innerWidth * innerHeight * 0.25) continue;
      if (r.left < hr.right - 1 && hr.left < r.right - 1 && r.top < hr.bottom - 1 && hr.top < r.bottom - 1) out.push(`${e.className || e.tagName} ${e.dataset.act ?? ''}`.trim());
    }
    if (hr.left < 0 || hr.right > innerWidth + 0.5 || hr.top < 0) out.push('提示条出屏');
    return out;
  });
}
/** 侧边两家名字：完整（没被裁）或者用省略号收尾；返回有问题的 */
async function sideNames(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.opp-side .nm > span:first-child, .opp-side .nm > .nmbtn')].flatMap((el) => {
    const name = (el.childNodes[0]?.textContent ?? '').trim();
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), pi = el.closest('.pi')!.getBoundingClientRect();
    const full = el.scrollWidth <= el.clientWidth + 1;
    const bad: string[] = [];
    if (!full && cs.textOverflow !== 'ellipsis') bad.push(`${name}：被裁、没省略号`);
    if (r.left < pi.left - 1 || r.right > pi.right + 1) bad.push(`${name}：伸出名牌`);
    return bad.map((b) => b + ` (${Math.round(el.scrollWidth)}/${Math.round(el.clientWidth)})`);
  }));
}
async function nameFull(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.opp-side .nm > span:first-child')].every((el) => el.scrollWidth <= el.clientWidth + 1));
}

async function check(page: Page, tag: string, needFull: boolean) {
  await waitMyTurn(page);
  await expect(page.locator('.scene > .hint')).toBeVisible();
  await page.waitForTimeout(300);
  expect(await hintOverlaps(page), `${tag} 提示条压到`).toEqual([]);
  await page.locator('.me [data-act="chat"]').click({ trial: true, timeout: 3000 });
  expect(await sideNames(page), `${tag} 侧边名字`).toEqual([]);
  if (needFull) expect(await nameFull(page), `${tag} 电脑名字完整`).toBe(true);
}

for (const lang of ['zh', 'en'] as const) {
  test(`轮到我出牌：提示条不压聊天按钮和名牌，侧边名字完整（${lang}）`, async ({ page }, info) => {
    await roomWithBots(page, lang, lang === 'en' ? 'Tester' : '测试');
    await check(page, `${info.project.name} ${lang}`, true);
    if (process.env.HINT_SHOTS) await page.screenshot({ path: `${process.env.HINT_SHOTS}/${info.project.name}-${lang}.png` });
  });
}

test('320×568 竖屏：提示条不压控件，侧边名字完整或省略号（中英）', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
  for (const lang of ['zh', 'en'] as const) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
    await ctx.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-wildtip-off', '1'); });
    const page = await ctx.newPage();
    await roomWithBots(page, lang, 'Tester');
    await check(page, `320 ${lang}`, false);
    if (process.env.HINT_SHOTS) await page.screenshot({ path: `${process.env.HINT_SHOTS}/320-${lang}.png` });
    await ctx.close();
  }
});

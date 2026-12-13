// 老大 12-13：首页一眼能找到「新手教程 / 怎么玩」。麻将、斗地主首页各一张卡片：宽屏在右边、竖屏在开始游戏下面；
// 不压主按钮和顶栏、不横向溢出、按钮 ≥44px、字对底色 AA；点了能打开教程 / 规则；英文版没有中文。
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.HOWTO_SHOTS;
const CJK = /[㐀-鿿]/;

/** 卡片：在屏内、不压 sel 里的东西、按钮够大、没横向溢出；返回问题列表 */
async function cardOk(page: Page, avoid: string[]) {
  return page.evaluate((avoid) => {
    const bad: string[] = [];
    const c = document.querySelector('.howto')!.getBoundingClientRect();
    if (c.left < 0 || c.right > innerWidth + 0.5) bad.push('卡片横向出屏');
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('页面横向溢出');
    for (const s of avoid) for (const el of document.querySelectorAll(s)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.left < c.right - 1 && c.left < r.right - 1 && r.top < c.bottom - 1 && c.top < r.bottom - 1) bad.push('压到 ' + s);
    }
    for (const b of document.querySelectorAll('.howto .btn')) { const r = b.getBoundingClientRect(); if (r.height < 44) bad.push('按钮矮于 44px'); }
    // 对比度：最坏情况按卡片底下是纯白算（底色 80% 不透明）
    const rgb = (s: string) => s.match(/[\d.]+/g)!.map(Number);
    const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const bgc = rgb(getComputedStyle(document.querySelector('.howto')!).backgroundColor);
    const a = bgc[3] ?? 1, bg = [0, 1, 2].map((i) => bgc[i] * a + 255 * (1 - a));
    for (const el of document.querySelectorAll('.howto h2, .howto li span, .howto .btn')) {
      const fg = rgb(getComputedStyle(el).color), L1 = lum(fg), L2 = lum(bg);
      const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      if (cr < 4.5) bad.push(`对比度 ${cr.toFixed(2)} < 4.5：${el.textContent?.slice(0, 12)}`);
    }
    return bad;
  }, avoid);
}

for (const lang of ['zh', 'en'] as const) {
  test(`麻将首页：「第一次玩？」卡片位置、大小、对比度；开始教程、看完整规则能打开（${lang}）`, async ({ page }, info) => {
    await page.goto(`/?lang=${lang}`);
    const card = page.locator('.home .howto');
    await expect(card).toBeVisible();
    expect(await cardOk(page, ['.home .hero .acts .btn', '.home .hero .wordmark', '.home .hero .games', '.home .bar > *'])).toEqual([]);
    const vp = page.viewportSize()!;
    const hero = (await page.locator('.home .hero').boundingBox())!, c = (await card.boundingBox())!;
    if (vp.width > vp.height) expect(c.x).toBeGreaterThanOrEqual(hero.x + hero.width - 1); // 横屏在右边
    else expect(c.y).toBeGreaterThanOrEqual(hero.y + hero.height - 1);                    // 竖屏在下面
    if (lang === 'en') expect(await card.innerText()).not.toMatch(CJK);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/mahjong-${lang}-${info.project.name}.png` });
    await card.locator('[data-act="tutOpen"]').click();
    await expect(page.locator('.sheet.tut')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.sheet.tut')).toHaveCount(0);
    await card.locator('[data-act="rules"]').click();
    await expect(page.locator('.sheet.rules')).toBeVisible();
  });
}

for (const lang of ['zh', 'en'] as const) {
  test(`斗地主首页：卡片在右边 / 下面，「斗地主怎么玩」4 页能翻、键盘能翻、图都加载、最后一页「知道了」（${lang}）`, async ({ page }, info) => {
    await page.goto(`/ddz?lang=${lang}`);
    const card = page.locator('.home .howto');
    await expect(card).toBeVisible();
    expect(await cardOk(page, ['.hero .acts .btn', '.hero .title', '.bar > *'])).toEqual([]);
    const vp = page.viewportSize()!;
    const acts = (await page.locator('.hero .acts').boundingBox())!, c = (await card.boundingBox())!;
    if (vp.width > vp.height) expect(c.x).toBeGreaterThanOrEqual(acts.x + acts.width - 1);
    else expect(c.y).toBeGreaterThanOrEqual(acts.y + acts.height - 1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ddz-${lang}-${info.project.name}.png` });
    await card.locator('[data-act="howtoOpen"]').click();
    const sheet = page.locator('.howto-sheet');
    await expect(sheet).toBeVisible();
    const titles: string[] = [];
    for (let i = 0; i < 4; i++) {
      titles.push(await sheet.locator('.sh-top b').innerText());
      await expect.poll(() => sheet.locator('img').evaluateAll((els) => els.every((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
      const box = (await sheet.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
      if (lang === 'en') expect(await sheet.innerText()).not.toMatch(CJK);
      if (SHOTS && i === 2) await page.screenshot({ path: `${SHOTS}/ddz-howto-${lang}-${info.project.name}.png` });
      if (i < 3) await sheet.locator('[data-act="howtoGo"]').last().click();
    }
    expect(new Set(titles).size).toBe(4);
    await expect(sheet.locator('.btn[data-act="closeOverlay"]')).toBeVisible(); // 最后一页「知道了」
    await page.keyboard.press('ArrowLeft');
    await expect(sheet.locator('.sh-top b')).toHaveText(titles[2]);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
}

// 找虫回合补的尺寸：中等横屏英文（卡片高不过屏）、iPhone SE 横屏（只留两条）、高竖屏（卡片紧跟在开始游戏下面，不飘到中间）
test('各种尺寸：卡片不压按钮顶栏、不出屏；竖屏紧跟开始游戏下面', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在 desktop 项目里换尺寸跑');
  for (const [w, h, lang] of [[720, 440, 'en'], [568, 320, 'zh'], [667, 375, 'en'], [1024, 768, 'en'], [1920, 1080, 'zh'], [820, 1180, 'zh'], [390, 844, 'en'], [320, 568, 'zh']] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of ['/', '/ddz']) {
      await page.goto(`${path}?lang=${lang}`);
      const card = page.locator('.home .howto');
      await expect(card).toBeVisible();
      const sel = path === '/' ? ['.home .hero .acts .btn', '.home .hero .wordmark', '.home .hero .games', '.home .bar > *'] : ['.hero .acts .btn', '.hero .title', '.bar > *'];
      expect(await cardOk(page, sel), `${path} ${w}×${h}`).toEqual([]);
      const c = (await card.boundingBox())!;
      if (w > h) expect(c.y + c.height, `${path} ${w}×${h} 卡片底边`).toBeLessThanOrEqual(h + 1);
      else {
        const above = (await page.locator(path === '/' ? '.home .hero' : '.hero .acts').boundingBox())!;
        expect(c.y - (above.y + above.height), `${path} ${w}×${h} 竖屏卡片离开始游戏太远`).toBeLessThan(60);
      }
      expect(await card.locator('li:visible').count(), `${path} ${w}×${h} 至少两条要点`).toBeGreaterThanOrEqual(2);
    }
  }
});

test('斗地主「怎么玩」：键盘翻到头焦点不丢，关掉回到入口按钮', async ({ page }) => {
  await page.goto('/ddz?lang=zh');
  await page.locator('[data-act="howtoOpen"]').click();
  for (let i = 0; i < 5; i++) { await page.keyboard.press('ArrowRight'); expect(await page.evaluate(() => !!document.activeElement?.closest('.howto-sheet'))).toBe(true); }
  await expect(page.locator('.howto-sheet .hw-foot .btn')).toBeFocused();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.howto-sheet'))).toBe(true);
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.howto-sheet'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-act="howtoOpen"]')).toBeFocused();
});

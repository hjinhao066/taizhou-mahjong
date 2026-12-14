// iPhone 主屏幕应用横屏（老大 12-14 截图，线上 -48 英文）：
// 1.「竖过来再横回去」提示不盖顶栏按钮、名牌；放进顶栏空当，6 秒后收成小图标，点图标再展开，点叉关；
// 2. 左手那家的竖列（暗牌、亮牌）不伸进我的名牌；矮到放不下时我的名牌横排，那家暗牌仍看得见；
// 3. 我的名牌、手牌不进刘海那侧的安全区，不出屏；「轮到你」提示也不盖按钮、名牌、顶栏。
// 安全区用 CDP Emulation.setSafeAreaInsetsOverride 模拟；iOS 让出顶部那一条按 fit.ts 的 lostTop：standalone + screen 比 inner 高。
import { expect, test, type Browser } from '@playwright/test';
import { roomWithBots } from './helpers';

// [宽, 高, 屏幕宽, 屏幕高, 左右安全区]：874×340 = iPhone 17 Pro 横着打开主屏幕图标被让掉 62pt；844×343 同理（iPhone 14）
const SIZES = [[874, 340, 874, 402, 62], [874, 402, 874, 402, 62], [844, 343, 844, 390, 47], [844, 390, 844, 390, 47], [568, 320, 568, 320, 0]] as const;

async function open(browser: Browser, [w, h, sw, sh, safe]: readonly number[], lang: string) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: { left: safe, right: safe, top: 0, bottom: safe ? 20 : 0 } });
  await page.addInitScript(([sw, sh, lang]) => {
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    Object.defineProperty(screen, 'width', { get: () => sw });
    Object.defineProperty(screen, 'height', { get: () => sh });
    localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-wildtip-off', '1'); localStorage.setItem('mj-lang', lang as string);
  }, [sw, sh, lang] as const);
  await roomWithBots(page);
  await page.locator('.hand .t').first().waitFor();
  await page.waitForTimeout(600);
  return { ctx, page };
}

/** 提示条（.fit-hint / .scene > .hint）压到的按钮、名牌；另外报它是不是钻进了顶栏、出了屏 */
const overlaps = (sel: string) => {
  const h = document.querySelector<HTMLElement>(sel);
  if (!h || h.hidden) return null;
  const R = (e: Element) => e.getBoundingClientRect();
  const hr = R(h);
  const hit = (b: DOMRect) => b.width > 0 && b.left < hr.right - 1 && hr.left < b.right - 1 && b.top < hr.bottom - 1 && hr.top < b.bottom - 1;
  const bad = [...document.querySelectorAll('.scene button, .scene [data-act], .scene .plate, .scene .avb, .scene .seal, .scene .dlr')]
    .filter((e) => !h.contains(e) && !e.contains(h) && !e.closest('.hand') && (e as HTMLElement).offsetParent !== null && hit(R(e)))
    .map((e) => (e as HTMLElement).dataset.act || e.className);
  return { bad, inView: hr.left >= 0 && hr.right <= innerWidth && hr.top >= 0 && hr.bottom <= innerHeight, top: hr.top };
};

for (const size of SIZES) for (const lang of ['en', 'zh']) {
  test(`${size[0]}×${size[1]}（安全区 ${size[4]}）${lang}：提示不盖按钮名牌；左家竖列不压我的名牌；名牌手牌不进安全区`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口、安全区在测试里自己设');
    const { ctx, page } = await open(browser, size, lang);
    const [, h, , sh, safe] = size;
    // 1. 转屏提示：被让掉顶部时才有；有就不能压到任何能点的东西或名牌
    const fit = await page.evaluate(overlaps, '.fit-hint');
    if (sh - h >= 40) {
      expect(fit, '有转屏提示').not.toBeNull();
      expect(fit!.bad, '转屏提示压到').toEqual([]);
      expect(fit!.inView).toBe(true);
    } else expect(fit).toBeNull();
    // 「轮到你」提示也一样，而且不钻进顶栏
    const hint = await page.evaluate(overlaps, '.scene > .hint');
    if (hint) {
      expect(hint.bad, '轮到你提示压到').toEqual([]);
      const barBottom = await page.evaluate(() => document.querySelector('.scene > .top')!.getBoundingClientRect().bottom);
      expect(hint.top, '轮到你提示不进顶栏').toBeGreaterThanOrEqual(barBottom - 1);
    }
    // 2 + 3. 名牌、左家竖列、手牌
    const m = await page.evaluate(() => {
      const R = (e: Element) => e.getBoundingClientRect();
      const mp = R(document.querySelector('.me > .plate')!);
      const tiles = [...document.querySelectorAll('.opp-left .backs .t, .opp-left .melds .t')].map(R);
      const hand = [...document.querySelectorAll('.hand .t')].map(R);
      return {
        plateL: mp.left, plateR: mp.right, plateB: mp.bottom,
        tileHit: tiles.filter((t) => t.left < mp.right && mp.left < t.right && t.top < mp.bottom && mp.top < t.bottom).length,
        backsH: R(document.querySelector('.opp-left .backs')!).height,
        handL: Math.min(...hand.map((x) => x.left)), handR: Math.max(...hand.map((x) => x.right)), W: innerWidth, H: innerHeight,
      };
    });
    expect(m.tileHit, '左家的牌压到我的名牌').toBe(0);
    expect(m.backsH, '左家暗牌还看得见').toBeGreaterThanOrEqual(20);
    expect(m.plateL, '我的名牌不进左边安全区').toBeGreaterThanOrEqual(safe - 0.5);
    expect(m.plateB).toBeLessThanOrEqual(m.H);
    expect(m.handL, '手牌不进左边安全区').toBeGreaterThanOrEqual(safe - 0.5);
    expect(m.handR, '手牌不进右边安全区').toBeLessThanOrEqual(m.W - safe + 0.5);
    await ctx.close();
  });
}

test('转屏提示 6 秒后收成小图标，仍不盖东西；点图标展开整句，点叉关掉', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '视口、安全区在测试里自己设');
  const { ctx, page } = await open(browser, SIZES[0], 'en');
  const fit = page.locator('.fit-hint');
  await expect(fit).not.toHaveClass(/mini/);
  await expect(fit.locator('span')).toBeVisible();
  await expect(fit).toHaveClass(/mini/, { timeout: 8000 });
  await expect(fit.locator('span')).toBeHidden();
  expect((await page.evaluate(overlaps, '.fit-hint'))!.bad).toEqual([]);
  await fit.locator('[data-act=fitOpen]').click();
  await expect(fit).not.toHaveClass(/mini/);
  await expect(fit.locator('span')).toBeVisible();
  expect((await page.evaluate(overlaps, '.fit-hint'))!.bad).toEqual([]);
  await fit.locator('[data-act=hideFit]').click();
  await expect(fit).toHaveCount(0);
  await ctx.close();
});

test('窄屏（568 宽，顶上被让掉）顶栏空当放不下：点小图标在顶栏下面弹一条完整提示，不盖按钮名牌，6 秒后收回，叉能关', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '自己设视口和安全区');
  test.setTimeout(60_000);
  for (const lang of ['en', 'zh']) {
    const { ctx, page } = await open(browser, [568, 276, 568, 320, 0], lang);
    const h = page.locator('.fit-hint');
    await expect(h).toHaveClass(/mini/); // 空当太窄，一进来就是小图标
    await page.locator('.fit-hint [data-act="fitOpen"]').click();
    await expect(h).toHaveClass(/drop/);
    const g = await page.evaluate(() => {
      const h = document.querySelector<HTMLElement>('.fit-hint')!, span = h.querySelector('span')!, bar = document.querySelector('.scene > .top')!.getBoundingClientRect();
      return { full: span.offsetWidth > 60 && span.scrollWidth <= span.clientWidth + 1 && span.scrollHeight <= span.clientHeight + 1, belowBar: h.getBoundingClientRect().top >= bar.bottom - 1 };
    });
    expect(g, lang).toEqual({ full: true, belowBar: true });
    const o = await page.evaluate(overlaps, '.fit-hint');
    expect(o!.bad, lang).toEqual([]);
    expect(o!.inView, lang).toBe(true);
    await expect(h).toHaveClass(/mini/, { timeout: 9000 }); // 几秒后自己收回
    await expect(h).not.toHaveClass(/drop/);
    await page.locator('.fit-hint [data-act="fitOpen"]').click();
    await expect(h).toHaveClass(/drop/);
    await page.locator('.fit-hint [data-act="hideFit"]').click();
    await expect(h).toHaveCount(0);
    await ctx.close();
  }
});

test('首页（旧图标横着打开，顶上被让掉）：转屏提示放进顶栏按钮之间的空当，不压登录、语言等按钮；窄屏点开在顶栏下面弹完整一条', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '自己设视口和安全区');
  test.setTimeout(90_000);
  const homeHits = () => {
    const h = document.querySelector<HTMLElement>('.fit-hint');
    if (!h) return null;
    const hr = h.getBoundingClientRect();
    const bad = [...document.querySelectorAll('button, a, input, [data-act], .plate')].filter((e) => !h.contains(e) && (e as HTMLElement).offsetParent !== null)
      .filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.left < hr.right - 1 && hr.left < b.right - 1 && b.top < hr.bottom - 1 && hr.top < b.bottom - 1; })
      .map((e) => e.className);
    return { bad, inView: hr.left >= 0 && hr.right <= innerWidth && hr.top >= 0 && hr.bottom <= innerHeight };
  };
  for (const [w, hgt, sw, sh, safe] of [[874, 340, 874, 402, 62], [844, 343, 844, 390, 47], [568, 276, 568, 320, 0]]) for (const lang of ['zh', 'en']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: { left: safe, right: safe, top: 0, bottom: safe ? 20 : 0 } });
    await page.addInitScript(([sw, sh, lang]) => {
      Object.defineProperty(navigator, 'standalone', { get: () => true });
      Object.defineProperty(screen, 'width', { get: () => sw }); Object.defineProperty(screen, 'height', { get: () => sh });
      localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-lang', lang as string);
    }, [sw, sh, lang] as const);
    await page.goto('/');
    const h = page.locator('.fit-hint');
    await expect(h).toHaveCount(1);
    await page.waitForTimeout(300);
    const tag = `${w}×${hgt} ${lang}`;
    expect(await page.evaluate(homeHits), tag).toEqual({ bad: [], inView: true });
    if (w === 568) {
      await page.locator('.fit-hint [data-act="fitOpen"]').click();
      await expect(h, tag).toHaveClass(/drop/);
      expect(await page.evaluate(homeHits), tag + ' 点开').toEqual({ bad: [], inView: true });
      await expect(h, tag).toHaveClass(/mini/, { timeout: 9000 });
      expect(await page.evaluate(homeHits), tag + ' 收回').toEqual({ bad: [], inView: true });
    }
    await ctx.close();
  }
});

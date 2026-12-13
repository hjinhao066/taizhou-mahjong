// 轮到你提示（老大 12-12）：自己回合有提示条、名牌呼吸、手牌亮；别人回合什么都没有；
// 后台时标题闪「轮到你了」，回来恢复；关掉动画时只有静态高亮和文字；没有震动 API 不报错。
import { expect, test, type Page } from '@playwright/test';
import { doubleTap, roomWithBots, st } from './helpers';
import { openTable } from './seeded-table';
const SHOTS = process.env.TURN_CUE_SHOTS; // 设了就把截图存到这个目录

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-hint-off', '1'); // 新手「双击出牌」那条关掉，单看新提示条
    const w = window as any;
    w.__mjCueQuiet = 0; // 测试里电脑出牌很快，不按「刚点过就不响」那 1.2 秒算
    w.__vib = [];
    Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value(p: any) { w.__vib.push(p); return true; } });
  });
});

/** 一次读全：提示状态和牌桌状态在同一帧里，不会读到一半换回合 */
const snap = (page: Page) => page.evaluate(() => {
  const S = (window as any).__mj;
  const v = S.view, g = v?.game;
  const bar = document.getElementById('turncue');
  const av = document.querySelector('.me .plate .avw');
  return {
    cue: document.documentElement.dataset.cue ?? '',
    bar: !!bar && !bar.hidden && getComputedStyle(bar).display !== 'none',
    barText: bar?.textContent ?? '',
    myPlay: !!g && v.stage === 'playing' && g.phase === 'play' && g.turn === v.me && !!g.legal,
    claimBtns: !!document.querySelector('.actions.claim'),
    ring: av ? getComputedStyle(av, '::before').animationName : 'none',
    ringContent: av ? getComputedStyle(av, '::before').content : 'none',
    over: !!document.querySelector('.sheet .pay'),
    stats: (window as any).__mjCue(),
    vib: (window as any).__vib.length,
  };
});

/** 一直打到轮到自己出牌；路上每一帧都检查：别人回合没有提示，能吃碰时是 claim 提示 */
async function playUntilMine(page: Page, seen: { claim: number; other: number }, timeout = 90_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const s = await snap(page);
    if (s.over) return false;
    if (s.myPlay) { expect(s.cue).toBe('play'); return true; }
    if (s.claimBtns) {
      expect(s.cue).toBe('claim');
      expect(s.bar).toBe(false); // 吃碰时不出「轮到你出牌」
      // 按钮区只往上跳，不能左右跑（竖屏靠 transform 居中，跳的动画不能顶掉它）
      if (!seen.claim) {
        const xs: number[] = [];
        for (let k = 0; k < 6; k++) { const b = await page.locator('.actions.claim').boundingBox({ timeout: 300 }).catch(() => null); if (!b) break; xs.push(Math.round(b.x)); await page.waitForTimeout(60); }
        if (xs.length >= 2) expect(Math.max(...xs) - Math.min(...xs), `按钮区左右跳了 ${xs.join(',')}`).toBeLessThanOrEqual(1);
      }
      if (!seen.claim++ && SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/claim-${test.info().project.name}.png` }); }
      await page.locator('.actions [data-act="pass"]').click({ timeout: 2000 }).catch(() => {});
    } else {
      // 别人回合：零干扰
      seen.other++;
      expect(s.cue, '别人回合不该有提示').toBe('');
      expect(s.bar).toBe(false);
      expect(s.ringContent).toBe('none');
    }
    await page.waitForTimeout(60);
  }
  throw new Error('等不到自己的回合');
}

async function discardOne(page: Page) {
  const drawn = page.locator('.hand .t.drawn.can');
  await doubleTap(page, (await drawn.count()) ? '.hand .t.drawn.can' : '.hand .t.can >> nth=0');
  await expect.poll(async () => (await st(page)).myTurn, { timeout: 5000 }).toBe(false);
}

test('自己回合有提示、别人回合没有；只在进入时响一次、震一次', async ({ page }, info) => {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await roomWithBots(page);
  const seen = { claim: 0, other: 0 };
  let turns = 0;
  for (let i = 0; i < 4; i++) {
    if (!(await playUntilMine(page, seen))) break;
    const s = await snap(page);
    expect(s.bar).toBe(true);
    expect(s.barText).toBe('轮到你出牌');
    expect(s.ring).toBe('tc-breathe');
    // 提示条在手牌上方、不压手牌，也没出屏
    await page.waitForTimeout(350); // 等提示条弹出的动画放完再量
    const bar = (await page.locator('#turncue').boundingBox())!;
    const hand = (await page.locator('.me .hand').boundingBox())!;
    const vp = page.viewportSize()!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(hand.y + 1);
    // 也不压自己的名牌
    const plate = await page.locator('.me .plate').boundingBox();
    if (plate) expect(bar.y + bar.height <= plate.y + 1 || bar.x >= plate.x + plate.width - 1 || bar.x + bar.width <= plate.x + 1).toBe(true);
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(vp.width);
    expect(bar.y).toBeGreaterThanOrEqual(0);
    if (!turns && SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/play-${info.project.name}.png` }); }
    // 同一回合里重画几次（改窗口大小）：不再响、不再震
    const before = s.stats.fired;
    await page.setViewportSize({ width: vp.width - 1, height: vp.height });
    await page.setViewportSize(vp);
    await page.waitForTimeout(100);
    expect((await snap(page)).stats.fired).toBe(before);
    turns++;
    await discardOne(page);
    const after = await snap(page);
    if (!after.myPlay) { expect(after.cue === '' || after.cue === 'claim').toBe(true); }
  }
  expect(turns).toBeGreaterThan(0);
  expect(seen.other).toBeGreaterThan(0);
  const s = await snap(page);
  expect(s.vib).toBeGreaterThan(0); // 每次进入都震了一下
  expect(s.vib).toBe(s.stats.vibes);
  console.log(`[turn-cue] ${info.project.name} 回合 ${turns}，进入 ${s.stats.fired} 次，响 ${s.stats.chimes}，震 ${s.vib}，吃碰提示 ${seen.claim} 次`);
  expect(errs).toEqual([]);
});

for (const muted of [true, false]) test(muted ? '打牌声音关掉后不响' : '打出的牌被碰走，下一回合仍响一次', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
  // 21 下家吃走摸牌，41 对手碰走。两局中间都没有自己的吃碰提示来打断去重。
  const table = await openTable(page, { first: muted ? 21 : 41 });
  const seen = { claim: 0, other: 0 };
  expect(await playUntilMine(page, seen)).toBe(true);
  const a = await snap(page);
  expect(a.stats.chimes, '开着声音时进入要响').toBeGreaterThan(0);
  if (muted) {
    await page.click('[data-act="sound"]');
    expect(await page.evaluate(() => (window as any).__mjAudio().prefs.sound)).toBe(false);
  }
  await discardOne(page);
  table.playBots();
  expect(await playUntilMine(page, seen)).toBe(true);
  const b = await snap(page);
  const taken = await page.evaluate(() => {
    const v = (window as any).__mj.view;
    return v.game.players.flatMap((p: any) => p.melds.filter((m: any) => m.from === v.me).map((m: any) => m.type));
  });
  expect(taken).toEqual([muted ? 'chi' : 'peng']);
  expect((await st(page)).discards).toBe(0);
  expect(b.bar).toBe(true);
  expect(b.barText).toBe('轮到你出牌');
  expect(b.stats.fired).toBe(a.stats.fired + 1);
  expect(b.stats.chimes).toBe(a.stats.chimes + (muted ? 0 : 1));
  expect(b.vib).toBe(a.vib + 1);
});

test('切到后台：标题闪「轮到你了」，回来恢复', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
  const hide = (on: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  await roomWithBots(page);
  const seen = { claim: 0, other: 0 };
  expect(await playUntilMine(page, seen)).toBe(true);
  expect(await page.title()).toBe('台州椒江麻将'); // 在前台不闪
  // 轮到自己时切走
  await hide(true);
  expect(await page.title()).toContain('轮到你了');
  await expect.poll(() => page.title(), { timeout: 3000 }).toBe('台州椒江麻将'); // 一亮一暗地闪
  await expect.poll(() => page.title(), { timeout: 3000 }).toContain('轮到你了');
  await hide(false);
  expect(await page.title()).toBe('台州椒江麻将');
  await page.waitForTimeout(1200);
  expect(await page.title()).toBe('台州椒江麻将');
  expect((await snap(page)).stats.flashing).toBe(false);
  // 先切走、后轮到自己：轮到时开始闪
  await discardOne(page);
  await hide(true);
  expect(await page.title()).toBe('台州椒江麻将'); // 别人回合不闪
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    const s = await snap(page);
    if (s.myPlay) break;
    if (s.claimBtns) { expect((await snap(page)).stats.flashing).toBe(true); await page.locator('.actions [data-act="pass"]').click({ timeout: 2000 }).catch(() => {}); }
    await page.waitForTimeout(60);
  }
  await expect.poll(() => snap(page).then((s) => s.stats.flashing)).toBe(true);
  await hide(false);
  expect(await page.title()).toBe('台州椒江麻将');
});

test('关掉动画：没有动画，只有静态高亮和文字；没有震动 API 不报错（英文）', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // iPhone：没有震动（后加的初始化脚本后跑，盖掉上面的假震动）
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: undefined }));
  await roomWithBots(page, 'en');
  const seen = { claim: 0, other: 0 };
  expect(await playUntilMine(page, seen)).toBe(true);
  const s = await snap(page);
  expect(s.bar).toBe(true);
  expect(s.barText).toBe('Your turn');
  expect(s.ring).toBe('none'); // 光圈还在（静态），但不呼吸
  expect(s.ringContent).not.toBe('none');
  const anims = await page.evaluate(() => document.getAnimations().map((a: any) => {
    const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
    const inCue = !!el && (el.id === 'turncue' || !!el.closest?.('#turncue, .me, .actions'));
    return { name: a.animationName ?? a.constructor.name, inCue };
  }).filter((x) => x.inCue || String(x.name).startsWith('tc-')));
  expect(anims).toEqual([]);
  if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/play-reduced-motion-en-desktop.png` }); }
  expect(s.stats.vibes).toBe(0);
  expect(errs).toEqual([]);
});

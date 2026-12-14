// 老大 12-13：扔道具命中动效。每个道具扔一次：命中层 .gfx 出现在目标头像正中、过一会儿自己消失；
// 四个座位互扔（我扔别人、别人扔我、别人扔别人）都命中各自头像；真点头像扔一次；减少动态效果只淡入淡出；英文道具名没有汉字；
// 道具面板 10 个按钮都在屏内、≥44px。GIFT_SHOTS 给了目录就按时间点截图（演示和报告用）。
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-wildtip-off', '1'); });
});

const IDS = ['like', 'flower', 'laugh', 'facepalm', 'cappuccino', 'firecracker', 'egg', 'tomato', 'thunder', 'heart'];
const CJK = /[㐀-鿿]/;

/** 等开局（四个头像都在） */
async function ready(page: Page) {
  await expect(page.locator('.plate .av')).toHaveCount(4, { timeout: 30_000 });
  await page.locator('.callout').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
}
/** 扔一个，量命中层：出现时中心离目标头像中心多远（按头像边长算）、多久消失 */
async function throwAndMeasure(page: Page, from: number, to: number, i: number) {
  return page.evaluate(async ({ from, to, i }) => {
    const me = (window as any).__mj.view.me as number;
    const pos = ['bottom', 'right', 'top', 'left'][(to - me + 4) % 4];
    const av = document.querySelector(`.plate[data-seat="${pos}"] .av`)!.getBoundingClientRect();
    const t0 = performance.now();
    (window as any).__mjEmote(from, to, i);
    const wait = (f: () => boolean, ms: number) => new Promise<boolean>((res) => { const t = performance.now(); const k = () => (f() ? res(true) : performance.now() - t > ms ? res(false) : requestAnimationFrame(k)); k(); });
    const sel = `.gfx[data-to="${to}"]`;
    const appeared = await wait(() => !!document.querySelector(sel), 2500);
    const at = performance.now() - t0;
    const g = document.querySelector(sel)?.getBoundingClientRect();
    const parts = document.querySelectorAll(`${sel} .gfx-p`).length;
    // 动画中间数帧：看掉没掉帧
    let frames = 0, worst = 0, last = performance.now();
    const fps = new Promise<void>((res) => { const k = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; frames++; if (n - t0 < at + 1000) requestAnimationFrame(k); else res(); }; requestAnimationFrame(k); });
    await fps;
    const gone = await wait(() => !document.querySelector(sel) && !document.querySelector('.fly'), 4000);
    return {
      appeared, gone, at: Math.round(at), total: Math.round(performance.now() - t0), parts, frames, worst: Math.round(worst),
      off: g ? Math.hypot(g.left + g.width / 2 - (av.left + av.width / 2), g.top + g.height / 2 - (av.top + av.height / 2)) / av.width : 99,
    };
  }, { from, to, i });
}

test('每个道具扔一次：四个座位互扔都命中各自头像，命中层出现后会消失', async ({ page }, info) => {
  test.setTimeout(180_000);
  await roomWithBots(page);
  await ready(page);
  const me = await page.evaluate(() => (window as any).__mj.view.me as number);
  const seats = [0, 1, 2, 3];
  for (let i = 0; i < IDS.length; i++) {
    // 轮着来：目标转一圈（含我自己），扔的人是目标的下家，所以「我扔别人」「别人扔我」「别人扔别人」都有
    const to = seats[(me + i) % 4], from = seats[(to + 1) % 4];
    const r = await throwAndMeasure(page, from, to, i);
    expect(r.appeared, `${IDS[i]} ${from}→${to} 出现`).toBe(true);
    expect(r.off, `${IDS[i]} ${from}→${to} 命中层离头像中心`).toBeLessThan(0.15);
    expect(r.parts, `${IDS[i]} 有命中动画零件`).toBeGreaterThan(0);
    expect(r.gone, `${IDS[i]} 消失`).toBe(true);
    // 命中后 1.2–2 秒（飞 0.7 秒 + 命中动画 + 一帧余量）
    expect(r.total - r.at, `${IDS[i]} 命中动画时长`).toBeGreaterThanOrEqual(1150);
    expect(r.total - r.at, `${IDS[i]} 命中动画时长`).toBeLessThan(2400);
    if (info.project.name === 'desktop') expect(r.frames, `${IDS[i]} 1 秒里的帧数`).toBeGreaterThanOrEqual(45);
  }
});

test('真点头像扔：面板 10 个道具都在屏内、按钮够大；选番茄，命中那家头像；页面没报错', async ({ page }) => {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await roomWithBots(page);
  await ready(page);
  const target = page.locator('.avb').first();
  const seat = Number(await target.getAttribute('data-seat'));
  await target.click();
  const pick = page.locator('.emote-pick');
  await expect(pick).toBeVisible();
  const btns = pick.locator('.emo-grid button');
  await expect(btns).toHaveCount(10);
  const vp = page.viewportSize()!;
  for (const b of await btns.all()) {
    const r = (await b.boundingBox())!;
    expect(r.width).toBeGreaterThanOrEqual(44); expect(r.height).toBeGreaterThanOrEqual(44);
    expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(vp.width + 1); expect(r.y + r.height).toBeLessThanOrEqual(vp.height + 1);
  }
  await btns.nth(IDS.indexOf('tomato')).click();
  const g = page.locator(`.gfx[data-gift="tomato"][data-to="${seat}"]`);
  await expect(g).toHaveCount(1, { timeout: 5000 });
  await expect(g).toHaveCount(0, { timeout: 5000 });  expect(errs).toEqual([]);
});

test('减少动态效果：只淡入淡出（没有粒子、头像不震），照样会消失', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await roomWithBots(page);
  await ready(page);
  const me = await page.evaluate(() => (window as any).__mj.view.me as number);
  const r = await throwAndMeasure(page, (me + 1) % 4, me, IDS.indexOf('firecracker'));
  expect(r.appeared).toBe(true);
  expect(r.parts).toBe(0);
  expect(r.gone).toBe(true);
  expect(r.total).toBeLessThan(2000);
});

test('英文版：10 个道具名都是英文', async ({ page }) => {
  await roomWithBots(page, 'en');
  await ready(page);
  await page.locator('.avb').first().click();
  const names = await page.locator('.emote-pick .emo-grid button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  expect(names).toHaveLength(10);
  for (const n of names) { expect(n.length).toBeGreaterThan(1); expect(n).not.toMatch(CJK); }
});

test('截图：每个道具命中动画的中间帧（GIFT_SHOTS）', async ({ page }, info) => {
  test.skip(!process.env.GIFT_SHOTS, '只在给了 GIFT_SHOTS 时出图');
  test.setTimeout(120_000);
  await roomWithBots(page);
  await ready(page);
  const me = await page.evaluate(() => (window as any).__mj.view.me as number);
  // GIFT_TO：扔给哪家（相对我：0 自己、1 下家、2 对家、3 上家，默认对家）；GIFT_AT：命中后哪几个时间点拍（毫秒，逗号隔开）
  const rel = Number(process.env.GIFT_TO ?? 2), ats = (process.env.GIFT_AT ?? '650').split(',').map(Number);
  for (let i = 0; i < IDS.length; i++) {
    const to = (me + rel) % 4, from = (to + 1) % 4;
    await page.evaluate(({ from, to, i }) => (window as any).__mjEmote(from, to, i), { from, to, i });
    let prev = 0;
    for (const at of ats) {
      await page.waitForTimeout(700 + at - prev); prev = 700 + at;
      await page.screenshot({ path: `${process.env.GIFT_SHOTS}/${info.project.name}-to${rel}-${i}-${IDS[i]}-${at}.png` });
    }
    await page.locator('.gfx').waitFor({ state: 'detached', timeout: 5000 });
  }
});

test('飞行中离桌：命中层和音效不跟到首页（找虫 12-13）', async ({ page }) => {
  await roomWithBots(page);
  await ready(page);
  const me = await page.evaluate(() => (window as any).__mj.view.me as number);
  await page.evaluate(() => { (window as any).__gfxSeen = 0; new MutationObserver(() => { if (document.querySelector('.gfx')) (window as any).__gfxSeen++; }).observe(document.body, { childList: true }); });
  await page.evaluate(({ from, to }) => (window as any).__mjEmote(from, to, 5), { from: (me + 1) % 4, to: me });
  page.once('dialog', (d) => d.accept());
  await page.locator('.top [data-act="leave"]').click();
  await expect(page.locator('.home')).toBeVisible();
  await page.waitForTimeout(1200); // 飞行 0.7 秒；没拦住的话这时命中层已经加到首页上
  expect(await page.evaluate(() => (window as any).__gfxSeen)).toBe(0);
  await expect(page.locator('.gfx, .fly')).toHaveCount(0);
});

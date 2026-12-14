// 老大 12-13：结算页「关键一手 · 换一张打呢？」的真实流程（浏览器能看见的行为）。
// 真实 Room.handle 发牌、真实出牌、真实结算帧，只替换传输层和牌墙种子；不注入假的结算帧。
// 固定的一手：东家 17 张 123456789m 123456s 12z，打东风（听南风 ×3），改打南风（听东风 ×3）；
// 打完后推 12 秒，下家电脑胡了这张，进结算。记录规则、边界在 test/hand-review*.test.ts。
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mulberry32 } from '../src/engine/tiles';
import { Room } from '../src/server/room';
import { buildGame, fakeIO } from '../test/helpers';
import { doubleTap } from './helpers';

const EAST = 108, SOUTH_KIND = 28;
const CJK = /[㐀-鿿]/;

test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone-portrait', '尺寸在用例里自己设，只跑一遍'));

async function toSettle(page: Page, w: number, h: number, lang: 'zh' | 'en') {
  await page.setViewportSize({ width: w, height: h });
  const acts: unknown[] = [], cries: any[] = [], chats: any[] = [], errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let tick!: (ms: number) => void;
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    const { io, run } = fakeIO(1);
    tick = run;
    io.watchers = () => 0;
    let starting = false;
    io.send = (id, msg) => {
      if (id !== 'qa') return;
      const m = JSON.parse(msg);
      if (m.t === 'memory') cries.push(m); // 记忆消息（兼容 -40 旧客户端，普通聊天仍是 chat）
      if (m.t === 'chat') chats.push(m);
      if (!starting) ws.send(msg); // 开局那一帧是随机牌，不发给页面
    };
    const room = Room.create('66620', io);
    room.d.picked = ['qa'];
    ws.onMessage((raw) => {
      if (raw === 'ping') return ws.send('pong');
      const m = JSON.parse(String(raw));
      if (m.t === 'start') { io.rnd = mulberry32(1); starting = true; }
      if (m.t === 'next') { io.rnd = mulberry32(1); cries.length = 0; chats.length = 0; }
      if (m.t === 'act') acts.push(m.a);
      const err = room.handle('qa', m);
      if (err) errors.push(String(err));
      if (starting) {
        starting = false;
        room.d.game = buildGame({ hands: ['123456789m 123456s 12z', '123456789p 123s 789s 1z', '147m 258s 147p 258p 1234z', '369m 369s 147p 258p 1234z'], de: '4z' });
        (room as any).afterAction();
      }
    });
    room.connect('qa', 'Ix');
  });
  await page.addInitScript(() => { for (const k of ['mj-tut-off', 'mj-hint-off', 'mj-legend-off']) localStorage.setItem(k, '1'); localStorage.setItem('mj-name', 'Ix'); });
  await page.goto('/?lang=' + lang);
  await page.click('[data-act=quick]');
  await page.click('[data-act=start]');
  if (w < 600 && h > w) await page.click('[data-act=keepPortrait]');
  await expect(page.locator(`.hand .t[data-id="${EAST}"]`)).toBeVisible();
  await doubleTap(page, `.hand .t[data-id="${EAST}"]`);
  await expect.poll(() => acts.length).toBe(1);
  tick(12000);
  await expect(page.locator('.settle')).toBeVisible();
  return { acts, cries, chats, errors, tick: (ms: number) => tick(ms) };
}

const inBody = (el: Locator) => el.evaluate((e) => {
  const b = e.closest('.st-body')!.getBoundingClientRect(), r = e.getBoundingClientRect();
  return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
});
/** 「下一局」没被遮住、整个在视口里 */
const nextClear = (page: Page) => page.locator('.settle [data-act=next]').evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
});

for (const [w, h, lang] of [[390, 844, 'zh'], [844, 390, 'zh'], [320, 640, 'en']] as const) {
  test(`入口在首屏、改打后两条结果和返回都看得见 ${w}x${h} ${lang}`, async ({ page }) => {
    const s = await toSettle(page, w, h, lang);
    const toggle = page.locator('.settle .hr-tog'), hr = page.locator('.settle .hr');
    // 入口：结算初始视口内、在明细前面、不挤掉「下一局」
    await expect(toggle).toBeVisible();
    expect(await inBody(toggle)).toBe(true);
    expect(await nextClear(page)).toBe(true);
    expect(await page.evaluate(() => document.querySelector('.st-body')!.firstElementChild!.classList.contains('hr'))).toBe(true);
    await expect(toggle).not.toHaveAttribute('aria-controls', /.*/);

    // 展开 → 点南风：实打 ×3、改打 ×3，两条结果和返回都在滚动区里
    await toggle.tap();
    await expect(toggle).toHaveAttribute('aria-controls', 'hr-body');
    await expect(hr.locator('.actual .hr-w em')).toHaveText('×3');
    await expect(hr.locator('.hr-hand [data-act=hrPick]')).toHaveCount(17);
    await hr.locator(`[data-act=hrPick][data-v="${SOUTH_KIND}"]`).tap();
    await expect(hr.locator('.alt .hr-w em')).toHaveText('×3');
    for (const sel of ['.actual', '.alt', '.hr-back']) expect(await inBody(hr.locator(sel)), sel).toBe(true);
    expect(await nextClear(page)).toBe(true);
    // 触屏至少 44×44、不横向溢出、不裁切
    const sizes = await hr.locator('button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height, r.left, r.right]; }));
    for (const [bw, bh, l, r] of sizes) { expect(bw).toBeGreaterThanOrEqual(43.5); expect(bh).toBeGreaterThanOrEqual(43.5); expect(l).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(w); }
    expect(await hr.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    if (lang === 'en') expect(await hr.innerText()).not.toMatch(CJK);

    // 返回后能接着换牌；这些点击不是打牌手势
    await hr.locator('.hr-back').tap();
    await expect(hr.locator('.alt')).toHaveCount(0);
    await hr.locator(`[data-act=hrPick][data-v="${SOUTH_KIND}"]`).tap();
    await expect(hr.locator('.alt')).toHaveCount(1);
    await toggle.tap();
    await expect(page.locator('#hr-body')).toHaveCount(0);
    expect(await nextClear(page)).toBe(true);
    expect(s.acts).toHaveLength(1);
    expect(s.errors).toEqual([]);
  });
}

test('键盘：Enter 展开、换选和返回，焦点留在原处；下一局后没有入口，AI 记忆气泡不再请求录音', async ({ page }) => {
  const s = await toSettle(page, 390, 844, 'zh');
  const toggle = page.locator('.settle .hr-tog'), hr = page.locator('.settle .hr');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toBeFocused();
  const south = hr.locator(`[data-act=hrPick][data-v="${SOUTH_KIND}"]`);
  await south.focus();
  await page.keyboard.press('Enter');
  await expect(hr.locator('.alt')).toHaveCount(1);
  await expect(south).toBeFocused();
  await hr.locator('.hr-back').focus();
  await page.keyboard.press('Enter');
  await expect(hr.locator('.alt')).toHaveCount(0);
  await expect(hr.locator('.hr-t.played')).toBeFocused();
  expect(s.acts).toHaveLength(1);

  await page.locator('.settle [data-act=next]').click();
  await expect(page.locator('.hand')).toBeVisible();
  await expect(page.locator('.hr')).toHaveCount(0);
  s.tick(11500);
  // p32（12-14 前是 p29，记忆句整体后移 3）：东风放给南家的上把记忆，只出气泡、不请求任何录音
  await expect.poll(() => s.cries.map((x) => x.seat)).toEqual([1]);
  expect(s.chats.every((x) => x.p < 28)).toBe(true); // 普通 chat 不带记忆句编号（12-14 起记忆句从 28 开始，25–27 是有配音的赖子梗）
  await expect(page.locator('.bubble')).toContainText(/你.*张|你打/);
  const asked: string[] = await page.evaluate(() => (window as any).__mjAudio().asked);
  expect(asked.filter((id) => /^p(2[89]|[3-9]\d)/.test(id))).toHaveLength(0); // 记忆句（28 起）没有录音
  expect(s.errors).toEqual([]);
});

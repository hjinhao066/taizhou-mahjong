// 第一轮挖虫（2026-12-12）确认的前端账号问题：每条修前失败、修后通过，留作回归。
// 账号接口全部用 page.route 假装，不建真账号；只在桌面跑。
import { expect, test, type Page, type Route } from '@playwright/test';

const user = (name: string) => ({ uid: 1, name, score: 0, games: 0, wins: 0, zimo: 0, best: 0 });
const empty = { total: 0, items: [], page: 1, pages: 1 };
const json = (r: Route, body: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const S = (page: Page) => page.evaluate(() => (window as any).__mj.user?.name ?? null);

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '账号逻辑和尺寸无关');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

test('C01 退出请求失败：保留登录、提示失败，不能假装退出成功', async ({ page }) => {
  await page.route('**/api/auth/me', (r) => json(r, { user: user('Alice') }));
  await page.route('**/api/auth/history*', (r) => json(r, empty));
  await page.route('**/api/auth/logout', (r) => r.abort());
  await page.goto('/?lang=zh');
  await page.click('[data-act="me"]');
  await page.click('[data-act="logout"]');
  await page.waitForTimeout(500);
  expect(await S(page)).toBe('Alice');
  await expect(page.locator('.toast')).toBeVisible();
});

test('C02 换账号：上一个账号迟到的战绩不能显示在新账号名下', async ({ page }) => {
  let who = 'Alice';
  let release: (() => void) | null = null;
  await page.route('**/api/auth/me', (r) => json(r, { user: user(who) }));
  await page.route('**/api/auth/logout', (r) => json(r, { ok: true }));
  await page.route('**/api/auth/login', (r) => { who = 'Bob'; return json(r, { user: user('Bob') }); });
  await page.route('**/api/auth/history*', (r) => {
    if (who === 'Alice') { release = () => void json(r, { total: 1, items: [{ room: '98765', tiles: 16, wilds: true, wind: 0, dealer: false, won: false, zimo: false, points: 0, at: 0, net: -5, mates: [] }], page: 1, pages: 1 }); return; }
    return json(r, empty);
  });
  await page.goto('/?lang=zh');
  await page.click('[data-act="me"]');
  await expect.poll(() => release !== null).toBe(true);
  await page.click('[data-act="logout"]');
  await page.click('[data-act="acct"]');
  await page.fill('#an', 'Bob'); await page.fill('#ap', 'secret12');
  await page.click('[data-act="acctGo"]');
  await page.click('[data-act="me"]');
  await expect(page.locator('#me-t')).toContainText('Bob');
  release!();
  await page.waitForTimeout(500);
  await expect(page.locator('.sheet.record')).not.toContainText('98765');
});

test('C03 打开战绩时断网：不崩，保留账号', async ({ page }) => {
  let off = false;
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.route('**/api/auth/me', (r) => (off ? r.abort() : json(r, { user: user('Alice') })));
  await page.route('**/api/auth/history*', (r) => (off ? r.abort() : json(r, empty)));
  await page.goto('/?lang=zh');
  await expect(page.locator('[data-act="me"]')).toBeVisible();
  off = true;
  await page.click('[data-act="me"]');
  await page.waitForTimeout(800);
  expect(errs).toEqual([]);
  expect(await S(page)).toBe('Alice');
});

test('C04 退出成功后，之前发出的账号刷新迟到也不能把人登回来', async ({ page }) => {
  let n = 0;
  let release: (() => void) | null = null;
  await page.route('**/api/auth/me', (r) => { if (++n === 1) return json(r, { user: user('Alice') }); release = () => void json(r, { user: user('Alice') }); });
  await page.route('**/api/auth/history*', (r) => json(r, empty));
  await page.route('**/api/auth/logout', (r) => json(r, { ok: true }));
  await page.goto('/?lang=zh');
  await page.click('[data-act="me"]');
  await expect.poll(() => release !== null).toBe(true);
  await page.click('[data-act="logout"]');
  await expect.poll(() => S(page)).toBeNull();
  release!();
  await page.waitForTimeout(500);
  expect(await S(page)).toBeNull();
});

test('C05 从邀请链接进房间再退出：首页认得出已登录账号', async ({ page }) => {
  await page.route('**/api/auth/me', (r) => json(r, { user: user('Alice') }));
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Alice'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code);
  await page.goto(`/?lang=zh&room=${code}`);
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('.lobby [data-act="leave"]');
  await expect(page.locator('.home')).toBeVisible();
  await expect.poll(() => S(page)).toBe('Alice');
});

// ---- 牌桌操作（本地 wrangler dev，电脑快速出牌）----
import { center, roomWithBots, sent, trackSends, waitMyTurn } from './helpers';

test('C07 断线时双击出牌：发不出去就不能把那张牌藏起来', async ({ page }) => {
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  await page.evaluate(() => { (window as any).__mj.conn.send = () => false; });
  const c = await center(page, '.hand .t.can >> nth=0');
  await page.mouse.dblclick(c.x, c.y);
  await page.waitForTimeout(300);
  await expect(page.locator('.hand .t.going')).toHaveCount(0);
});

test('C08 别人回合点的牌，不能和自己回合的第一下凑成双击', async ({ page }) => {
  await trackSends(page);
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  const id = await page.locator('.hand .t.can >> nth=0').getAttribute('data-id');
  const sel = `.hand .t[data-id="${id}"]`;
  const c = await center(page, sel);
  await page.evaluate(() => { const v = (window as any).__mj.view; v.__turn = v.game.turn; v.game.turn = (v.me + 1) % 4; });
  await page.mouse.click(c.x, c.y);
  await page.evaluate(() => { const v = (window as any).__mj.view; v.game.turn = v.__turn; });
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(400);
  expect(await sent(page)).toBe(0);
});

test('C09 弹窗开着时，焦点在底下的手牌上按 Enter 不能出牌', async ({ page }) => {
  await trackSends(page);
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  await page.click('.hand .t.can >> nth=0');
  await page.evaluate(() => {
    const S = (window as any).__mj;
    S.overlay = 'rules';
    (document.querySelector(`.hand .t[data-id="${S.sel}"]`) as HTMLElement).focus();
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect(await sent(page)).toBe(0);
});

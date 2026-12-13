// 账号（老大 12-12）：注册只要用户名 + 密码、提醒自己记住密码；登录后用账号名入座、打完一局记分和历史；
// 改密码（先输旧密码）、退出、错密码限速。游客流程不变由其他用例覆盖。
import { expect, test, type Page } from '@playwright/test';
import { doubleTap, fastIfRemote, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  // 本地 wrangler dev 认请求里的 CF-Connecting-IP：每条用例换个假 IP，限速互不影响（线上 Cloudflare 会改成真 IP）
  if (!process.env.E2E_URL) await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '10.9.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) });
});

async function authForm(page: Page, tab: 'login' | 'register', name: string, pw: string) {
  await page.click('[data-act="acct"]');
  await page.click(`[data-act="acctTab"][data-v="${tab}"]`);
  await page.fill('#an', name);
  await page.fill('#ap', pw);
  await page.click('[data-act="acctGo"]');
}

test('账号：注册 → 账号名入座 → 打完一局记战绩 → 改密码 → 退出 → 新密码登录（中英文）', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '账号流程和尺寸无关，在桌面跑一遍；手机尺寸看截图');
  const name = 'T' + Date.now().toString(36).slice(-8);
  await page.goto('/?lang=zh');
  await expect(page.locator('[data-act="acct"]')).toHaveText('登录 / 注册');
  await page.click('[data-act="acct"]');
  await page.click('[data-act="acctTab"][data-v="register"]');
  await expect(page.locator('.acct-note')).toHaveText('请自己记住密码：不用邮箱，忘了没法找回。');
  // 名字不合规：当场提示
  await page.fill('#an', 'admin');
  await page.fill('#ap', 'secret12');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.acct-err')).toHaveText('这个名字不能用，换一个');
  await page.fill('#an', name);
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.home .plate.acct .nm')).toHaveText(name);
  await expect(page.locator('.home .plate.acct .sc')).toHaveText('0');
  // cookie 是 HttpOnly：页面脚本读不到
  expect(await page.evaluate(() => document.cookie)).not.toContain('mj_s');

  // 进房间：用账号名入座，打完一局
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await fastIfRemote(page);
  await expect.poll(() => page.evaluate(() => { const v = (window as any).__mj.view; return v.seats[v.me].name; })).toBe(name);
  await page.click('[data-act="start"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  for (;;) {
    const mine = await waitMyTurn(page, true, 180_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet .pay')).toBeVisible();
  const net = await page.evaluate(() => { const v = (window as any).__mj.view; return v.game.result.money[v.me] as number; });
  await page.click('.sheet [data-act="leave"]');

  // 我的战绩：累计积分 = 这局输赢，1 局，历史一条
  await expect(page.locator('.home .plate.acct')).toBeVisible();
  await page.click('.home .plate.acct');
  await expect(page.locator('.sheet.record')).toBeVisible();
  await expect(page.locator('.me-body .st').first().locator('b')).toHaveText(`${net > 0 ? '+' : ''}${net}`);
  await expect(page.locator('.me-body .st').nth(1).locator('b')).toHaveText('1');
  await expect(page.locator('.rt.hist tbody tr')).toHaveCount(1);
  await expect(page.locator('.rt.hist tbody tr td.mates')).toContainText('电脑');
  await page.screenshot({ path: info.outputPath('me.png') });

  // 改密码：旧密码错不行；对了才改
  await page.click('[data-act="pwToggle"]');
  await page.fill('#po', 'wrongpass');
  await page.fill('#pn', 'newsecret34');
  await page.click('[data-act="pwGo"]');
  await expect(page.locator('.pw .acct-err')).toHaveText('旧密码不对');
  await page.fill('#po', 'secret12');
  await page.fill('#pn', 'newsecret34');
  await page.click('[data-act="pwGo"]');
  await expect(page.locator('#toast.on')).toContainText('密码改好了');

  // 退出 → 旧密码登不上、新密码能登
  await page.click('[data-act="logout"]');
  await expect(page.locator('[data-act="acct"]')).toBeVisible();
  await authForm(page, 'login', name, 'secret12');
  await expect(page.locator('.acct-err')).toHaveText('用户名或密码不对');
  await page.fill('#ap', 'newsecret34');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.home .plate.acct .nm')).toHaveText(name);

  // 英文：首页、战绩页没有中文（用户名是英文）
  await page.goto('/?lang=en');
  await expect(page.locator('.home .plate.acct .nm')).toHaveText(name);
  await page.click('.home .plate.acct');
  await expect(page.locator('.rt.hist tbody tr')).toHaveCount(1);
  const cjk = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('.sheet.record th, .sheet.record .st span, .sheet.record .pw-tog, .sheet.record h2, .sheet.record td:not(.mates)'))) if (/[一-鿿]/.test(el.textContent ?? '')) out.push(el.textContent!);
    return out;
  });
  expect(cjk).toEqual([]);
});

test('错密码限速：同一个用户名连续错 5 次锁住，对的密码也要等', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' || !!process.env.E2E_URL, '线上不测（会锁自己的 IP 10 分钟）；单元测试另外覆盖');
  const name = 'L' + Date.now().toString(36).slice(-8);
  await page.goto('/?lang=zh');
  await authForm(page, 'register', name, 'secret12');
  await expect(page.locator('.home .plate.acct')).toBeVisible();
  await page.click('.home .plate.acct');
  await page.click('[data-act="logout"]');
  await authForm(page, 'login', name, 'bad1');
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('.acct-err')).toHaveText('用户名或密码不对');
    await page.fill('#ap', 'bad' + i);
    await page.click('[data-act="acctGo"]');
  }
  await page.fill('#ap', 'bad-last');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.acct-err')).toHaveText(/输错太多次，\d+ 分钟后再试/);
  await page.fill('#ap', 'secret12');
  await page.click('[data-act="acctGo"]');
  await expect(page.locator('.acct-err')).toHaveText(/输错太多次/);
});

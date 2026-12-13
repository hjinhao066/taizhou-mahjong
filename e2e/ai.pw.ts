// 大模型电脑：要口令才能选付费模型；一局 1 人 + 3 个模型电脑打完，每步合法，结算页有用量。
// 只在给了口令时跑：AI_PASS=… AI_MODEL=or-ds-flash（默认）
// 坏密钥降级：本地 wrangler dev 带 --var OPENROUTER_API_KEY:bad 跑，EXPECT_FALLBACK=1，期望每步都是规则机器人接手、牌局不卡。
import { expect, test } from '@playwright/test';
import { doubleTap, waitMyTurn } from './helpers';

// 新手教程默认关掉（单独有一条测它）
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!sessionStorage.getItem('tut-test')) localStorage.setItem('mj-tut-off', '1'); }); });

const PASS = process.env.AI_PASS;
const MODEL = process.env.AI_MODEL ?? 'or-ds-flash';
const EXPECT_FALLBACK = process.env.EXPECT_FALLBACK === '1';

test('1 人 + 3 个模型电脑打完一局', async ({ page }, info) => {
  test.skip(!PASS || info.project.name !== 'desktop', '没给 AI_PASS 或不是桌面');
  test.setTimeout(900_000);
  await page.goto('/?lang=zh');
  await page.evaluate((n) => localStorage.setItem('mj-name', n), 'AItest');
  await page.click('[data-act=\"quick\"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  for (let i = 0; i < 3; i++) { await page.locator('[data-act="addBot"]').first().click(); await expect(page.locator('[data-act="addBot"]')).toHaveCount(2 - i); }
  // 没口令选不了付费模型
  await expect(page.locator(`select[data-change="model"] option[value="${MODEL}"]`).first()).toBeDisabled();
  await page.fill('#pass', 'wrong-pass');
  await page.click('[data-act="unlock"]');
  await expect(page.locator('#toast.on')).toContainText('口令不对');
  await page.fill('#pass', PASS!);
  await page.click('[data-act="unlock"]');
  await expect(page.locator('.ok')).toBeVisible();
  for (let s = 1; s <= 3; s++) {
    const sel = page.locator(`select[data-change="model"][data-seat="${s}"]`);
    await sel.selectOption(MODEL);
    await expect(sel).toHaveValue(MODEL);
  }
  const t0 = Date.now();
  await page.click('[data-act="start"]');
  for (;;) {
    const mine = await waitMyTurn(page, true, 600_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  const ms = Date.now() - t0;
  await expect(page.locator('.sh-ai')).toBeVisible();
  const r = await page.evaluate(() => {
    const v = (window as any).__mj.view;
    return { usage: v.usage, log: v.aiLog, money: v.game.result.money };
  });
  const u = r.usage.filter(Boolean);
  const calls = u.reduce((a: number, x: any) => a + x.calls, 0);
  const cost = u.reduce((a: number, x: any) => a + x.cost, 0);
  const fb = r.log.filter((e: any) => e.fallback);
  const fbWhy = fb.reduce((a: any, e: any) => ((a[e.why] = (a[e.why] ?? 0) + 1), a), {});
  const summary = { model: MODEL, handMs: ms, calls, inTok: u.reduce((a: number, x: any) => a + x.inTok, 0), outTok: u.reduce((a: number, x: any) => a + x.outTok, 0), cost, avgMs: Math.round(u.reduce((a: number, x: any) => a + x.ms, 0) / Math.max(1, calls)), steps: r.log.length, fallbacks: fb.length, fbWhy };
  console.log('AI_SUMMARY ' + JSON.stringify(summary));
  await page.screenshot({ path: info.outputPath(`ai-${MODEL}.png`), fullPage: true });
  expect(r.money.reduce((a: number, b: number) => a + b, 0)).toBe(0);
  if (EXPECT_FALLBACK) expect(fb.length).toBe(r.log.length);
  else expect(calls).toBeGreaterThan(0);
});

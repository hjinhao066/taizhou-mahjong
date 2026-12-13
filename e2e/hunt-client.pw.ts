// Client bug hunt (2026-12-12). Each test here FAILS on the current build and documents one bug.
// Run: E2E_URL=http://127.0.0.1:8790 npx playwright test e2e/hunt-client.pw.ts --project=desktop
import { test, expect, type Page } from '@playwright/test';
import { roomWithBots, waitMyTurn, trackSends, sent } from './helpers';

const tutOff = (page: Page) => page.addInitScript(() => { if (!sessionStorage.getItem('tut-on')) localStorage.setItem('mj-tut-off', '1'); });
const tutOn = (page: Page) => page.addInitScript(() => { sessionStorage.setItem('tut-on', '1'); });

async function lobbyWithTutorial(page: Page, l: 'zh' | 'en' = 'zh') {
  await tutOn(page);
  await page.goto(`/?lang=${l}`);
  await page.evaluate(() => { localStorage.setItem('mj-name', 'Tester'); localStorage.removeItem('mj-tut-off'); });
  await page.click('[data-act="quick"]');
  await expect(page.locator('.sheet.tut')).toBeVisible();
}

test('home: rules -> "beginner tutorial" button opens the tutorial', async ({ page }) => {
  await page.goto('/?lang=zh');
  await page.click('.home .bar [data-act="rules"]');
  await page.click('.rules-body [data-act="tutOpen"]'); // 首页卡片里也有一个（-38 起），点规则页里那个
  await expect(page.locator('.sheet.tut')).toBeVisible({ timeout: 3000 });
});

test('tutorial: Escape after ticking "don\'t show again" still remembers it', async ({ page }) => {
  await lobbyWithTutorial(page);
  await page.click('.tut-off input');
  await expect(page.locator('.tut-off input')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet.tut')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('mj-tut-off'))).toBe('1');
});

test('tutorial reopened from rules shows the saved "don\'t show again" as checked', async ({ page }) => {
  await tutOff(page);
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Tester'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('.lobby [data-act="rules"]');
  await page.click('.rules-body [data-act="tutOpen"]'); // 首页卡片里也有一个（-38 起），点规则页里那个
  await expect(page.locator('.sheet.tut')).toBeVisible();
  await expect(page.locator('.tut-off input')).toBeChecked();
});

test('tutorial: keyboard user can page through with Enter (focus survives re-render)', async ({ page }) => {
  await lobbyWithTutorial(page);
  await page.focus('[data-act="tutNext"]');
  await page.keyboard.press('Enter');
  await expect(page.locator('.sheet.tut h2 small')).toContainText('2/6');
  await page.keyboard.press('Enter');
  await expect(page.locator('.sheet.tut h2 small')).toContainText('3/6', { timeout: 2000 });
});

test('muted seat does not carry over into the next room', async ({ page }) => {
  await tutOff(page);
  page.on('dialog', (d) => d.accept());
  await roomWithBots(page, 'zh');
  const seat = await page.locator('.avb[data-seat]').first().getAttribute('data-seat');
  await page.click(`.avb[data-seat="${seat}"]`);
  await page.click('[data-act="muteSeat"]');
  await expect(page.locator('.mutebadge')).toHaveCount(1);
  await page.click('.top [data-act="leave"]');
  await expect(page.locator('.home')).toBeVisible();
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('[data-act="start"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  expect(await page.evaluate(() => [...(window as any).__mj.muted])).toEqual([]);
  await expect(page.locator('.mutebadge')).toHaveCount(0);
});

// Hold back WebSocket state messages (like an iPad tab in the background), answer the server raw, and release the
// newest one when it offers me a chi/peng after >4 unseen events. noteEvents() then skips the batch and never updates
// lastDiscKind, so the claim voice names the previous tile.
test('voice: chi/peng after a skipped event batch plays one callout', async ({ page }, info) => {
  test.skip(info.project.name === 'phone-portrait', '竖屏先提示横过来，这条慢测在横屏和桌面跑');
  test.setTimeout(420_000);
  await tutOff(page);
  await page.route('**/voice/**', (r) => r.abort());
  await page.addInitScript(() => {
    const w = window as any;
    w.__hold = false; w.__held = []; w.__lastN = 0; w.__acted = '';
    const topN = (m: any) => { const e = m?.game?.evs ?? []; return e.length ? e[e.length - 1].n ?? 0 : 0; };
    const Orig = WebSocket;
    class W extends Orig {
      _h: any = null;
      constructor(u: string | URL, p?: string | string[]) {
        super(u, p);
        w.__ws = this;
        this.addEventListener('message', (e) => {
          let m: any = null; try { m = JSON.parse(String(e.data)); } catch { /* ping */ }
          if (w.__hold && m?.t === 'state') { w.__held.push(m); return; }
          if (m?.t === 'state') w.__lastN = topN(m);
          this._h?.(e);
        });
      }
      set onmessage(h: any) { this._h = h; }
      get onmessage() { return this._h; }
    }
    w.WebSocket = W;
    w.__step = () => {
      const m = w.__held[w.__held.length - 1];
      if (!m) return 'wait';
      const g = m.game, L = g?.legal;
      const raw = (a: object, k: string) => { if (w.__acted !== k) { w.__acted = k; w.__ws.send(JSON.stringify(a)); } };
      if (m.stage === 'result') { raw({ t: 'next' }, 'next' + m.handNo); return 'next'; }
      if (!g) return 'wait';
      const C = L?.claim;
      if (C && !L.responded) {
        if ((C.peng || C.chi?.length) && topN(m) - w.__lastN > 4) {
          w.__hold = false; w.__held = [];
          w.__ws._h({ data: JSON.stringify(m) });
          return 'claim';
        }
        raw({ t: 'act', a: { type: 'pass' } }, 'p' + g.seq);
        return 'pass';
      }
      if (g.phase === 'play' && g.turn === m.me && L?.discard?.length) { raw({ t: 'act', a: { type: 'discard', tile: L.discard[L.discard.length - 1] } }, 'd' + g.seq); return 'disc'; }
      return 'wait';
    };
  });
  await roomWithBots(page, 'zh');
  // 配音不再退回浏览器朗读（12-13）：看客户端要求放了哪几句（key），不看 speechSynthesis
  const asked = () => page.evaluate(() => (window as any).__mjAudio().asked as string[]);
  await expect.poll(async () => (await asked()).length, { timeout: 60_000 }).toBeGreaterThan(0);
  await page.evaluate(() => {
    const w = window as any;
    // 电脑第一句可能是闲聊，庄家此时还没出牌。先从当前已收到的状态驱动，
    // 否则服务端会一直等庄家，测试也一直等下一条推送。
    w.__held = [w.__mj.view];
    w.__hold = true;
  });

  const end = Date.now() + 200_000;
  let r = '';
  while (Date.now() < end && (r = await page.evaluate(() => (window as any).__step())) !== 'claim') await page.waitForTimeout(40);
  expect(r).toBe('claim');
  const want = await page.evaluate(() => {
    const k = (window as any).__mj.view.game.discard.tile >> 2;
    return 't-' + (k < 9 ? 'm' + (k + 1) : k < 18 ? 's' + (k - 8) : k < 27 ? 'p' + (k - 17) : ['we', 'ws', 'ww', 'wn', 'dr', 'dg', 'dw'][k - 27]);
  });
  const before = (await asked()).length;
  if (await page.locator('.actions [data-act="peng"]').count()) await page.click('.actions [data-act="peng"]');
  else {
    await page.click('.actions [data-act="chi"]');
    if (await page.locator('.chi-pick [data-act="chi"]').count()) await page.click('.chi-pick [data-act="chi"]');
  }
  await expect.poll(async () => (await asked()).slice(before).join(' | '), { timeout: 10_000 }).toMatch(/peng|chi/);
  // 12-13 起吃碰只喊一个词（不再连念被拿走的那张 ${want}）
  const said = (await asked()).slice(before).filter((k) => /^(chi|peng)/.test(k));
  expect(said[0], `claimed ${want}`).toMatch(/^(chi|peng)$/);
});

test('emote picker left open when leaving does not pop up in the next room', async ({ page }) => {
  await tutOff(page);
  page.on('dialog', (d) => d.accept());
  await roomWithBots(page, 'zh');
  await page.click('.avb[data-seat]');
  await expect(page.locator('.emote-pick')).toBeVisible();
  await page.click('.top [data-act="leave"]');
  await expect(page.locator('.home')).toBeVisible();
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('[data-act="start"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.emote-pick')).toHaveCount(0);
});

test('Enter while the settings dialog is open does not discard the tile selected behind it', async ({ page }) => {
  await tutOff(page);
  await trackSends(page);
  await roomWithBots(page, 'zh');
  await waitMyTurn(page);
  await page.click('.hand .t.can >> nth=0');
  expect(await page.evaluate(() => (window as any).__mj.sel)).toBeGreaterThanOrEqual(0);
  await page.click('[data-act="settings"]');
  await expect(page.locator('.set-panel')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  expect(await sent(page)).toBe(0);
});

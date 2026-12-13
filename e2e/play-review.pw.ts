import { expect, test, type Page } from '@playwright/test';
import { roomWithBots, sent, trackSends } from './helpers';
import { installFreeze } from './freeze';
import { playHumans } from '../test/helpers';

const init = (page: Page, name = 'Alexanderson') => page.addInitScript((n) => {
  localStorage.setItem('mj-tut-off', '1');
  localStorage.setItem('mj-name', n);
}, name);

test('手机初屏能按开始，切换规则和滚动后也能按', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '覆盖独立触屏尺寸');
  for (const [width, height] of [[844, 390], [568, 320], [320, 568], [375, 667], [390, 844], [440, 956], [1366, 1024]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    try {
      await init(page);
      await page.goto('/?lang=en');
      await page.click('[data-act=quick]');
      const start = page.locator('.lobby [data-act=start]');
      await expect(start).toBeVisible();
      await expect(page.locator('.theme-entry'), String(width)).toBeInViewport({ ratio: 0.99, timeout: 1500 });
      await expect(start, String(width)).toBeInViewport({ ratio: 0.99, timeout: 1500 });
      const sizes = await page.locator('.lobby').evaluate(el => {
        const h = el.querySelector('.sh-head')!.getBoundingClientRect().height;
        const bad = [...el.querySelectorAll('button,input,select')].filter(x=>{
          const r = x.getBoundingClientRect();
          return r.width > 0 && (r.width < 43.9 || r.height < 43.9);
        }).map(x=>x.getAttribute('data-act'));
        return {h,bad,overflow:[el,...el.querySelectorAll('.lobby-body,.seat-list,.pace-row,.seat-row')].some(x => x.scrollWidth > x.clientWidth+1)};
      });
      expect(sizes.h).toBeLessThanOrEqual(width > 1024 ? 68 : 52);
      expect(sizes.bad).toEqual([]);
      expect(sizes.overflow).toBe(false);
      const invite = page.locator('.lobby [data-act=qrToggle]');
      await invite.tap();
      await expect(page.locator('.lobby .qr-img')).toBeInViewport({ ratio: 0.99 });
      await expect(start).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press('Escape');
      await expect(page.locator('.lobby .qrbox')).toHaveCount(0);
      await expect(page.locator('.lobby .seat-list')).toBeVisible();
      await page.locator('[data-act=tiles][data-v="13"]').tap();
      await expect(page.locator('[data-act=tiles][data-v="13"]')).toHaveAttribute('aria-pressed','true');
      await page.locator('.seat-row.empty [data-act=addBot]').last().tap();
      await expect(page.locator('.seat-row.empty')).toHaveCount(2);
      await expect(start).toBeInViewport({ ratio: 0.99 });
      const b = (await start.boundingBox())!;
      await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);
      await expect.poll(() => page.evaluate(()=>(window as any).__mj.view.stage)).not.toBe('lobby');
    } finally { await page.close(); }
  }
});

test('换座弹窗阻止背景操作，拒绝后回到原处，暗色跟随系统', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop');
  await init(page);
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto('/?lang=en');
  await page.click('[data-act=quick]');
  const start = page.locator('.lobby [data-act=start]');
  await start.focus();
  const code = await page.evaluate(()=>(window as any).__mj.view.code);
  const guest = await browser.newPage();
  try {
    await init(guest, 'Christopher');
    await guest.goto('/?lang=en&room='+code);
    await guest.locator('.seat-row:not(.empty):not(.mine) [data-act=sit]').click();
    await expect(page.locator('.swapask')).toBeVisible();
    await expect(page.locator('.swapask')).toHaveAttribute('aria-modal','true',{timeout:1500});
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.locator('[data-act=swapNo]')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('[data-act=swapYes]')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-act=swapNo]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.swapask')).toHaveCount(0);
    await expect(guest.locator('#toast')).toContainText('declined');
    await expect(start).toBeFocused();
    await page.emulateMedia({colorScheme:'light'});
    await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  } finally {await guest.close();}
});

test('按住 Enter 不会替玩家确认出牌，松开再按才打出', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop');
  await init(page);
  await trackSends(page);
  await roomWithBots(page);
  const tile = page.locator('.hand .t.can').first();
  await tile.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await sent(page)).toBe(0);
  await page.keyboard.press('Enter');
  expect(await sent(page)).toBe(1);
});

test('结算互换后，实际打牌的人保留本局输赢和累计，等待的是新座位上的人', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop');
  await installFreeze(page);
  await roomWithBots(page);
  // 确定的真实牌局，走完引擎、房间结算、换座、准备，再重放推送。
  const { r } = playHumans(1, 21);
  const money = r.d.game!.result!.money;
  expect(money[0]).not.toBe(money[1]);
  r.handle('p0', {t:'sit', seat:1});
  r.handle('p1', { t: 'swapAns', id: r.view(1).swapReq!.id, ok: true });
  r.handle('p0', {t:'next'});
  r.handle('p2', {t:'next'});
  r.handle('p3', {t:'next'});
  await page.evaluate(v => {
    const w = window as any;
    w.__hold = true;
    w.__fake = true;
    w.__ws.dispatchEvent(new MessageEvent('message', {data:JSON.stringify(v)}));
    w.__fake = false;
  }, r.view(1));
  await expect(page.locator('.settle .wait')).toHaveText('还在等：P1', {timeout:5000});
  const mine = page.locator('.pay .st-row.mine');
  await expect(mine.locator('.st-nm')).toContainText('P0');
  await expect(mine.locator('.rdytag.on')).toHaveText('✓ 已准备');
  await expect(mine.locator('.cum')).toHaveText((money[0] > 0 ? '+' : '') + String(money[0]).replace('-', '−'));
});

test('新一局同样的动作序号不会继承上局的过', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('mj-auto-hu', '0')); // 手动胡模式
  test.skip(info.project.name !== 'desktop');
  await installFreeze(page);
  await roomWithBots(page);
  const push = (handNo: number) => page.evaluate(hand => {
    const w=window as any;
    w.__hold=true;
    const v=structuredClone(w.__last);
    v.game.legal.hu=true;
    v.handNo=hand;
    w.__fake=true;
    w.__ws.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(v)}));
    w.__fake=false;
  },handNo);
  await push(3);
  await page.locator('[data-act=dismiss]').click();
  await push(3);
  await expect(page.locator('.actions [data-act=hu]')).toHaveCount(0);
  await push(4);
  await expect(page.locator('.actions [data-act=hu]')).toBeVisible({timeout:2000});
});

test('换座超时广播丢失，背景仍能恢复，过期请求不重新弹出', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop');
  await installFreeze(page);
  await page.clock.install();
  await page.goto('/?lang=zh');
  await page.click('[data-act=quick]');
  const start = page.locator('[data-act=start]');
  await start.focus();
  const push = () => page.evaluate(() => {
    const w = window as any;
    const v = structuredClone(w.__last);
    v.swapReq = { id:'expired', from:1, to:v.me, left:500 };
    w.__hold = true;
    w.__fake = true;
    w.__ws.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(v)}));
    w.__fake = false;
  });
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await push();
  await expect(page.locator('.swapask')).toBeVisible();
  await page.clock.fastForward(1500);
  await expect(page.locator('.swapask')).toHaveCount(0);
  await expect(start).toBeFocused();
  await push();
  await expect(page.locator('.swapask')).toHaveCount(0);
});

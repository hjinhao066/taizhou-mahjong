import { expect, test, type Page } from '@playwright/test';
import { roomWithBots } from './helpers';
import { installFreeze } from './freeze';

const current = (page: Page) => page.evaluate(() => {
  const { skin, tiles, back } = document.documentElement.dataset;
  return [skin, tiles, back];
});
async function hand(page: Page, n: number, twice = true) {
  await page.evaluate(({n, twice}) => {
    const w = window as any;
    w.__hold = w.__fake = true;
    const v = { ...w.__last, handNo: n, gid: 'round-' + n };
    for (let i=0; i < (twice ? 2 : 1); i++) w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(v) }));
    w.__fake = false;
  }, {n, twice});
}

test('每局按序轮换，同一局重复消息和刷新不跳，关闭保留自选三项，恢复从下一局开始', async ({page}) => {
  await installFreeze(page);
  await roomWithBots(page);
  const sets = [await current(page)];
  await page.reload();
  if ((page.viewportSize()?.height ?? 0) > (page.viewportSize()?.width ?? 0)) {
    const keep = page.locator('[data-act=keepPortrait]');
    await page.locator('.hand .t').first().waitFor({state:'attached'});
    if (await keep.isVisible()) await keep.click();
  }
  await page.waitForSelector('.hand .t');
  expect(await current(page)).toEqual(sets[0]);
  for(let i=2; i<=9; i++){await hand(page,i); sets.push(await current(page));}
  expect(sets.map(s=>s[0])).toEqual(['moon','rail','whale','cat','court','firebird','koi','crane','moon']);
  expect(new Set(sets.map(s=>s[1])).size).toBe(8);
  expect(sets.every(s=>s[1]===s[2])).toBe(true);
  await page.click('.top [data-act=settings]');
  const auto = page.locator('[data-act=rotateThemes]');
  await expect(auto).toBeChecked();
  await auto.uncheck();
  for(const [k,v] of [['Skin','dragon'],['Fin','bamboo'],['Back','agate']]) await page.click('[data-act=set'+k+'][data-v='+v+']');
  await page.keyboard.press('Escape');
  await hand(page,10);
  expect(await current(page)).toEqual(['dragon','bamboo','agate']);
  await page.reload();
  await page.locator('.hand .t').first().waitFor({state:'attached'});
  if (await page.locator('[data-act=keepPortrait]').isVisible()) await page.click('[data-act=keepPortrait]');
  await page.click('.top [data-act=settings]');
  await expect(auto).not.toBeChecked();
  await hand(page,11);
  expect(await current(page)).toEqual(['dragon','bamboo','agate']);
  await auto.check();
  expect(await current(page)).toEqual(['dragon','bamboo','agate']);
  await hand(page,12);
  expect((await current(page))[0]).not.toBe('dragon');
});

test('准备页直达设置，许愿失败保留草稿和请求号，双击只提交一次，切换语言和重画不丢字', async ({page}) => {
  await page.addInitScript(()=>localStorage.setItem('mj-tut-off','1'));
  await page.goto('/?lang=en');
  await page.click('[data-act=quick]');
  const entry=page.locator('[data-act=themeSettings]');
  await expect(entry).toContainText(/Settings/);
  await entry.click();
  const box=page.locator('#theme-wish'), send=page.locator('[data-act=sendWish]');
  await box.fill('  \u200b');
  await expect(send).toBeDisabled();
  const draft='Moonlight on glass 🪷';
  await box.fill(draft);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Mist');
  await page.click('.set-panel [data-act=lang]');
  await expect(box).toHaveValue(draft+'\nMist');
  const attempts: any[]=[];
  let release!: ()=>void;
  const pending = new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/theme-wish', async route=>{
    attempts.push(route.request().postDataJSON());
    if(attempts.length===1) return route.abort();
    await pending;
    return route.fulfill({status:204});
  });
  await send.click();
  await expect(page.locator('.wish-status')).toContainText('重试');
  await expect(box).toHaveValue(draft+'\nMist');
  await page.keyboard.press('Escape');
  await expect(entry).toBeFocused();
  await entry.click();
  await expect(box).toHaveValue(draft+'\nMist');
  await send.evaluate((el:any)=>{el.click();el.click()});
  await expect(send).toBeDisabled();
  await expect.poll(()=>attempts.length).toBe(2);
  expect(attempts[0]).toEqual(attempts[1]);
  release();
  await expect(page.locator('.wish-status')).toContainText('已收到');
  await expect(box).toHaveValue('');
  await expect(send).toBeDisabled();
  expect(attempts).toHaveLength(2);
});

// 使用本地隔离的 D1 和测试口令，禁止向线上写测试数据。
test('本地真接口：提交的主题只有管理员能看', async ({page, baseURL}, info) => {
  test.skip(info.project.name !== 'desktop' || !!process.env.E2E_URL || new URL(baseURL!).hostname !== '127.0.0.1', '仅本地测试库');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off','1'));
  await page.goto('/?lang=zh');
  await page.click('[data-act=quick]');
  await page.click('[data-act=themeSettings]');
  const text = '竹影与月光 · ' + Date.now();
  await page.fill('#theme-wish', text);
  const res = page.waitForResponse(r => r.url().endsWith('/api/theme-wish'));
  await page.click('[data-act=sendWish]');
  expect((await res).status()).toBe(204);
  await expect(page.locator('.wish-status')).toContainText('已收到');
  await page.goto('/admin/stats');
  await expect(page.locator('body')).not.toContainText(text);
  await page.fill('input[name=p]', 'e2e-admin-pass');
  await page.locator('.login button').click();
  await expect(page.locator('#theme-wishes')).toContainText(text);
});
test('新玩家在准备页看到的开局预告与实际首局一致，设置入口在首屏', async ({page}) => {
  await page.addInitScript(()=>localStorage.setItem('mj-tut-off','1'));
  await page.goto('/?lang=zh');
  await page.click('[data-act=quick]');
  const gear=page.locator('[data-act=themeSettings]');
  await expect(gear).toBeInViewport({ratio:0.99,timeout:1500});
  await gear.click();
  expect(await page.locator('.theme-next').textContent()).toBe('开局 · 水阁邀月 · 奶油瓷');
});

test('老玩家开局前手选后刷新仍用本次搭配，下一局再继续轮换', async ({page})=>{
  await installFreeze(page);
  await page.addInitScript(()=>localStorage.setItem('mj-theme-hands','prior-round'));
  await page.goto('/?lang=zh');
  await page.click('[data-act=quick]');
  await page.click('[data-act=themeSettings]');
  await page.click('[data-act=setSkin][data-v=cat]');
  await page.click('[data-act=setFin][data-v=agate]');
  await page.reload();
  await page.click('[data-act=start]');
  if ((page.viewportSize()?.height ?? 0) > (page.viewportSize()?.width ?? 0)) await page.click('[data-act=keepPortrait]');
  await page.waitForSelector('.hand .t');
  expect(await current(page)).toEqual(['cat','agate','agate']);
  await hand(page,2);
  expect(await current(page)).toEqual(['court','amber','amber']);
});
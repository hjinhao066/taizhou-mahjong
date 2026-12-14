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
  expect(sets.map(s=>s[1])).toEqual(['ivory','glacier','pearl','glacier','ivory','agate','celadon','porcelain','ivory']);
  expect(sets.map(s=>s[2])).toEqual(['honey','ink','violet','azure','pine','wine','pine','navy','honey']);
  await page.click('.top [data-act=settings]');
  const auto = page.locator('[data-act=rotateThemes]');
  await expect(auto).toBeChecked();
  await auto.uncheck();
  for(const [k,v] of [['Skin','dragon'],['Fin','celadon'],['Back','wine']]) await page.click('[data-act=set'+k+'][data-v='+v+']');
  await page.keyboard.press('Escape');
  await hand(page,10);
  expect(await current(page)).toEqual(['dragon','celadon','wine']);
  await page.reload();
  await page.locator('.hand .t').first().waitFor({state:'attached'});
  if (await page.locator('[data-act=keepPortrait]').isVisible()) await page.click('[data-act=keepPortrait]');
  await page.click('.top [data-act=settings]');
  await expect(auto).not.toBeChecked();
  await hand(page,11);
  expect(await current(page)).toEqual(['dragon','celadon','wine']);
  await auto.check();
  expect(await current(page)).toEqual(['dragon','celadon','wine']);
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
  expect(await current(page)).toEqual(['cat','agate','wine']);
  await hand(page,2);
  expect(await current(page)).toEqual(['court','ivory','pine']);
});

test('同一桌景收藏不同牌背，隔局按收藏轮换，关掉后保持整套', async ({page}) => {
  await installFreeze(page);
  await roomWithBots(page);
  await page.click('.top [data-act=settings]');
  const star = page.locator('[data-act=saveLook]');
  const list = page.locator('[data-act=showLooks]');
  const pick = page.locator('[data-act=useLook]');
  const cycle = page.locator('[data-act=rotateThemes]');
  const only = page.locator('[data-act=onlyLooks]');
  await expect(star).toBeVisible({ timeout: 2500 });
  await page.click('[data-act=setSkin][data-v=rail]');
  await page.click('[data-act=setFin][data-v=glacier]');
  await page.click('[data-act=setBack][data-v=wine]');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-act=setBack][data-v=bone]');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await list.click();
  await expect(pick).toHaveCount(2);
  await expect(only).not.toBeChecked();
  await expect(page.locator('.theme-next')).toContainText('星海鲸游');
  // 模拟另一个操作占住 Web Lock。刷新不能丢失刚选的轮换方式。
  await page.evaluate(async () => {
    if (!navigator.locks) return;
    await new Promise<void>(ready => {
      void navigator.locks.request('mj-looks', () => { ready(); return new Promise<void>(() => {}); });
    });
  });
  await only.check();
  await expect(page.locator('.theme-next')).toContainText('酒红');
  const a = ['rail','glacier','wine'], b = ['rail','glacier','bone'];
  await page.reload();
  await page.locator('.hand .t').first().waitFor({state:'attached'});
  if (await page.locator('[data-act=keepPortrait]').isVisible()) await page.click('[data-act=keepPortrait]');
  expect(await current(page)).toEqual(b);
  await page.click('.top [data-act=settings]');
  await list.click();
  await expect(only).toBeChecked();
  await hand(page, 22);
  expect(await current(page)).toEqual(a);
  await hand(page, 23);
  expect(await current(page)).toEqual(b);
  await cycle.uncheck();
  await pick.first().click();
  expect(await current(page)).toEqual(a);
  await hand(page, 24);
  expect(await current(page)).toEqual(a);
  await cycle.check();
  await star.click();
  await hand(page, 25);
  expect(await current(page)).toEqual(b);
  await hand(page, 26);
  expect(await current(page)).toEqual(b);
  await star.click();
  await expect(list).toHaveCount(0);
  await hand(page, 27);
  expect(await current(page)).toEqual(['whale','pearl','violet']);
});

test('收藏在准备页一键套用，切语言和刷新不丢，拒绝写入时说明只在本页生效', async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, val) {
      if (key === 'mj-looks' && (window as any).__blocked) throw new Error('blocked');
      return set.call(this, key, val);
    };
  });
  await page.goto('/?lang=en');
  await page.click('[data-act=quick]');
  await page.click('[data-act=themeSettings]');
  const star = page.locator('[data-act=saveLook]');
  await expect(star).toBeVisible({timeout: 2500});
  await star.focus();
  await page.keyboard.press('Enter');
  await expect(star).toBeFocused();
  await page.click('[data-act=setSkin][data-v=cat]');
  await page.click('[data-act=showLooks]');
  await page.click('[data-act=useLook]');
  expect(await current(page)).toEqual(['moon','ivory','honey']);
  await page.click('.set-panel [data-act=lang]');
  await expect(star).toHaveAttribute('aria-pressed','true');
  await page.reload();
  await page.click('[data-act=themeSettings]');
  await expect(star).toHaveAttribute('aria-pressed','true');
  await page.evaluate(()=>{ (window as any).__blocked = true; });
  await star.click();
  await expect(page.locator('.looks-warning')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-act=themeSettings]')).toBeFocused();
});

test('另一个标签页的收藏消息晚到，恢复写入时保留双方修改，整套写失败不混搭', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', '同源存储验证一次');
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off','1');
    addEventListener('storage', e => e.stopImmediatePropagation(), true);
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, val) {
      if (key === (window as any).__failKey) throw new Error('quota');
      return set.call(this, key, val);
    };
  });
  await page.goto('/?lang=zh');
  await page.click('[data-act=quick]');
  await page.click('[data-act=themeSettings]');
  const tab = await context.newPage();
  await tab.route('**/blank-local', r => r.fulfill({ contentType: 'text/html', body: '<title>Local</title>' }));
  await tab.goto('/blank-local');
  const save = page.locator('[data-act=saveLook]');
  const stored = () => tab.evaluate(() => JSON.parse(localStorage.getItem('mj-looks')!).sets);
  const other = ['rail','glacier','bone'];
  await tab.evaluate(a => localStorage.setItem('mj-looks',JSON.stringify({sets:[a],only:false})), other);
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(stored, {timeout:2000}).toEqual([other,['moon','ivory','match']]);
  await page.evaluate(()=>{ (window as any).__failKey = 'mj-looks'; });
  await save.click();
  await expect(page.locator('.looks-warning')).toBeVisible();
  await tab.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('mj-looks')!);
    data.sets.push(['cat','glacier','match']);
    localStorage.setItem('mj-looks', JSON.stringify(data));
  });
  await page.evaluate(()=>{ (window as any).__failKey = ''; });
  await page.click('[data-act=showLooks]');
  await page.check('[data-act=onlyLooks]');
  await expect(page.locator('.looks-warning')).toHaveCount(0);
  await expect.poll(stored).toEqual([other,['cat','glacier','match']]);
  await page.click('[data-act=removeLook][data-v="cat/glacier/match"]');
  await expect.poll(stored).toEqual([other]);

  await page.evaluate(()=>{ (window as any).__failKey = 'mj-back'; });
  await page.click('[data-act=useLook]');
  expect(await current(page)).toEqual(other);
  await expect(page.locator('.looks-warning')).toBeVisible();
  const onDisk = await page.evaluate(()=>['mj-skin','mj-tiles','mj-back'].map(k=>localStorage.getItem(k)));
  expect(onDisk).toEqual([null,null,null]);
  await tab.close();
});

test('存过碳纤维、榫接竹和旧图案牌背的老玩家：换成默认牌材和纯色，收藏去重后照常轮换', async ({page}) => {
  await installFreeze(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-skin', 'rail');
    localStorage.setItem('mj-tiles', 'amber');
    localStorage.setItem('mj-back', 'bamboo');
    localStorage.setItem('mj-looks', JSON.stringify({ only: true, sets: [
      ['rail','bamboo','match'], ['rail','ivory','match'], ['court','amber','glacier'], ['koi','celadon','amber'],
    ]}));
  });
  const stone: string[] = [];
  page.on('request', r => { if (r.url().includes('/assets/stone-')) stone.push(new URL(r.url()).pathname); });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await roomWithBots(page);
  expect(await current(page)).toEqual(['rail','ivory','honey']);
  expect(await page.evaluate(() => ['mj-tiles','mj-back'].map(k => localStorage.getItem(k)))).toEqual(['ivory','match']);
  // 正面有图、牌背有颜色，不是空白牌
  const face = page.locator('.hand .t img').first();
  await expect.poll(() => face.evaluate(i => getComputedStyle(i).backgroundImage)).toContain('stone-ivory-face.webp');
  expect(await page.locator('.opp-top .bk img').first().evaluate(i => getComputedStyle(i).backgroundColor)).toBe('rgb(184, 102, 31)');
  await page.click('.top [data-act=settings]');
  await expect(page.locator('[data-act=setFin][aria-pressed=true]')).toHaveAttribute('data-v', 'ivory');
  await expect(page.locator('[data-act=setBack][aria-pressed=true]')).toHaveAttribute('data-v', 'match');
  await page.click('[data-act=showLooks]');
  await expect(page.locator('[data-act=useLook]')).toHaveCount(3);
  await expect(page.locator('.look-list')).not.toContainText(/碳纤维|榫接竹|竞速|月岭/);
  await expect(page.locator('[data-act=onlyLooks]')).toBeChecked();
  await page.keyboard.press('Escape');
  await hand(page, 2);
  expect(await current(page)).toEqual(['court','ivory','azure']);
  await hand(page, 3);
  expect(await current(page)).toEqual(['koi','celadon','pine']);
  await hand(page, 4);
  expect(await current(page)).toEqual(['rail','ivory','honey']);
  expect(stone.filter(p => /amber|bamboo|-back\./.test(p))).toEqual([]);
  expect(errors).toEqual([]);
});

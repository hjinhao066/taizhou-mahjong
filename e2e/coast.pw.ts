import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

test('开场图不可用仍有全名、语言切换和快速开局', async ({ page }) => {
  await page.route('**/assets/*webp', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mj-skin', 'unknown');
    localStorage.setItem('mj-tiles', '../bad');
    localStorage.setItem('mj-tut-off', '1');
  });
  await page.goto('/?lang=zh');
  expect(await page.locator('.home h1').innerText()).toBe('台州椒江麻将');
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'jade');
  await expect(page.locator('html')).toHaveAttribute('data-tiles', 'ivory');
  await page.fill('#code', '12345');
  await page.click('.home [data-act=lang]');
  await expect(page.locator('.home h1')).toHaveText('Taizhou Jiaojiang Mahjong');
  await expect(page.locator('#code')).toHaveValue('12345');
  await page.click('[data-act=renameOpen]');
  expect(await page.locator('#rn').inputValue()).toMatch(/^Player \d+$/);
  await page.keyboard.press('Escape');
  // 英文首页没有中文；唯一例外是切语言按钮上的「中文」（老大 12-13：按钮写要切到的语言）
  await expect(page.locator('.home')).not.toContainText(/[\u4e00-\u9fff]/, { useInnerText: true }).catch(async () => {
    expect(await page.locator('.home').evaluate((h) => { const c = h.cloneNode(true) as HTMLElement; c.querySelectorAll('[data-act="homeLang"] span').forEach((e) => e.remove()); return c.textContent!.match(/[\u4e00-\u9fff]+/g); })).toBeNull();
  });
  await page.click('[data-act=quick]');
  await expect(page.locator('.seat-list')).toBeVisible();
});

test('十八桌八材，切换保留节点、牌背和英文牌标，刷新恢复', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  const assets = new Set<string>();
  page.on('request', r => assets.add(new URL(r.url()).pathname));
  await roomWithBots(page, 'en');
  expect([...assets].some(p => /\/tiles\/(pearl|porcelain)\//.test(p))).toBe(false);
  // 英文角标用独立标记，开关前后共用同一套无字母的透明矢量牌面。
  expect([...assets].some(p => p.startsWith('/tiles/ink/'))).toBe(true);
  expect([...assets].some(p => p.startsWith('/tiles/ink/en/'))).toBe(false);
  const english = await page.locator('.hand .t .tl').allTextContents();
  expect(english).toHaveLength(await page.locator('.hand .t').count());
  expect(english.length).toBeGreaterThan(0);
  expect([...assets].filter(p => p.startsWith('/assets/stone-')).sort()).toEqual([
    '/assets/stone-ivory-back.webp', '/assets/stone-ivory-face.webp',
  ]);
  const first = await page.locator('.hand .t.can img').first().elementHandle();
  await page.click('[data-act=settings]');
  const skins = page.locator('[data-act=setSkin]'), fins = page.locator('[data-act=setFin]');
  expect(await skins.count()).toBeGreaterThanOrEqual(18);
  expect(await fins.count()).toBeGreaterThanOrEqual(8);
  await expect(page.locator('.set-panel')).not.toContainText(/[\u4e00-\u9fff]/);
  for (const [choices, key] of [[skins,'skin'],[fins,'tiles']] as const) {
    for (const el of await choices.all()) {
      const v = (await el.getAttribute('data-v'))!;
      await el.click();
      await expect(page.locator('html')).toHaveAttribute('data-' + key, v);
      await expect(el).toHaveAttribute('aria-pressed', 'true');
      await expect(choices.and(page.locator('[aria-pressed=true]'))).toHaveCount(1);
      expect(await el.evaluate(e => e.clientHeight)).toBeGreaterThanOrEqual(42);
      expect(await page.locator('.set-panel').evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
  expect(await first!.evaluate(e => e.isConnected)).toBe(true);
  await expect(page.locator('.hand .t img').first()).toHaveAttribute('src', /^tiles\/ink\/\w+\.svg$/);
  expect(await page.locator('.hand .t .tl').allTextContents()).toEqual(english);
  await expect.poll(() => page.locator('.set-panel img,.hand .t img,.opp-top .bk img').evaluateAll(imgs => imgs.length > 0 && imgs.every(i => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
  const last = await page.locator('html').evaluate(e => [e.dataset.skin,e.dataset.tiles]);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-skin', last[0]!);
  await expect(page.locator('html')).toHaveAttribute('data-tiles', last[1]!);
});

test('英文教程每步都有牌例，翻页从顶部开始', async ({ page }) => {
  await page.goto('/?lang=en');
  await page.click('.home .bar [data-act=rules]');
  await page.click('.sheet.rules [data-act=tutOpen]');
  for(let i = 0; i < 6; i++) {
    const body = page.locator('.tut-body');
    await expect(body).not.toContainText(/[\u4e00-\u9fff]/);
    expect(await body.locator('.t img').count()).toBeGreaterThan(0);
    expect(await body.evaluate(e => e.scrollTop)).toBe(0);
    await body.evaluate(e => { e.scrollTop = e.scrollHeight; });
    if (i < 5) await page.click('[data-act=tutNext]');
  }
});

test('开局让手牌先加载，退出房间停止预取', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  const files: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/^\/(tiles|voice)\//.test(path)) files.push(path);
  });
  await roomWithBots(page);
  await expect.poll(() => files.some(f => f.startsWith('/voice/'))).toBe(true);
  const first = (pattern: RegExp) => files.findIndex(f => pattern.test(f));
  expect(first(/^\/tiles\/ink\/[mps][1-9]\.svg/)).toBeGreaterThanOrEqual(0);
  expect(first(/^\/tiles\/ink\/[mps][1-9]\.svg/)).toBeLessThan(first(/^\/voice\//));
  page.once('dialog', d => d.accept());
  await page.click('[data-act=leave]');
  await expect(page.locator('.home')).toBeVisible();
  const count = files.filter(f => f.startsWith('/voice/')).length;
  await page.waitForTimeout(2100);
  expect(files.filter(f => f.startsWith('/voice/'))).toHaveLength(count);
});

test('深色模式十八套桌布与色样匹配，所有材质组合都能显示', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  await page.click('[data-act=settings]');
  const result = await page.evaluate(async () => {
    const doc = document.documentElement;
    const colors = new Set<string>(), faces = new Set<string>(), backs = new Set<string>();
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    const bad: string[] = [];
    for (const skin of document.querySelectorAll<HTMLButtonElement>('[data-act=setSkin]')) {
      skin.click();
      colors.add(getComputedStyle(doc).getPropertyValue('--felt-1'));
      // 翡翠的整幅绒面印在桌板上，其余桌布的暗纹在伪元素上。
      const table = document.querySelector('.bg .tbl')!;
      if (skin.dataset.v === 'jade') {
        if (!getComputedStyle(table).backgroundImage.includes('estuary-felt.webp')) bad.push('jade');
      } else if (getComputedStyle(table, '::before').backgroundImage === 'none') bad.push(skin.dataset.v!);
      for (const fin of document.querySelectorAll<HTMLButtonElement>('[data-act=setFin]')) {
        fin.click();
        const front = '.hand .t img', back = '.opp-top .bk img';
        for (const [set, sel] of [[faces, front], [backs, back]] as const) {
          const img = document.querySelector<HTMLImageElement>(sel)!;
          await img.decode();
          set.add(img.src + style(sel).backgroundImage);
        }
        if (doc.dataset.skin !== skin.dataset.v || doc.dataset.tiles !== fin.dataset.v) bad.push(skin.dataset.v + '/' + fin.dataset.v);
      }
    }
    return { colors: colors.size, faces: faces.size, backs: backs.size, bad };
  });
  expect(result).toEqual({ colors: 18, faces: 8, backs: 8, bad: [] });
});

test('开局提示不遮住设置，离桌后不再出现', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  await page.click('[data-act=settings]');
  await page.waitForTimeout(2350);
  expect(await page.locator('.wildtip').isVisible()).toBe(false);
  await page.click('.set-panel [data-act=closeOverlay]');
  page.once('dialog', d => d.accept());
  await page.click('[data-act=leave]');
  await expect(page.locator('.home')).toBeVisible();
  expect(await page.locator('.wildtip').isVisible()).toBe(false);
});

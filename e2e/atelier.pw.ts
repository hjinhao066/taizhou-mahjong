import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

const art = ['dragon', 'koi', 'moon', 'crane','rail','whale','cat','court','firebird'];

test('新桌景按方向只加载所选大图，设置先用缩略图，旧请求晚到不改选择', async ({page}) => {
  const files = new Set<string>();
  page.on('request', r => {
    const name = new URL(r.url()).pathname.split('/').pop()!;
    if (name.startsWith('table-')) files.add(name);
  });
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page, 'en');
  await expect(page.locator('.me .seal')).toHaveText('E');
  await expect(page.locator('.me .avme')).toHaveAttribute('aria-label', /Dealer/);
  await expect(page.locator('.me .nmbtn')).toHaveAttribute('aria-label', /Tester East/);
  const root = page.locator('html');
  expect(await root.getAttribute('data-skin')).toBe('moon');
  const {width, height} = page.viewportSize()!;
  const size = height > width ? '-tall' : '';
  const full = (scene: string) => 'table-' + scene + size + '.webp';
  const shown = () => page.locator('.bg .tbl').evaluate(el => getComputedStyle(el, '::before').backgroundImage);
  await expect.poll(() => [...files]).toEqual([full('moon')]);
  await page.click('[data-act=settings]');
  await expect.poll(() => [...files].sort()).toEqual([full('moon'), ...art.map(s => 'table-' + s + '-thumb.webp')].sort());
  const choose = (value: string) => page.click('[data-act=setSkin][data-v=' + value + ']');
  let resume!: () => void;
  const delay = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/' + full('rail'), async route => { await delay; await route.continue(); });
  try {
    await choose('rail');
    await expect.poll(() => files.has(full('rail'))).toBe(true);
    // 额外保留引用，避免换背景时浏览器直接取消上一张的在途请求。
    await page.evaluate(src => {
      const img = new Image();
      img.src = '/assets/' + src;
      Object.assign(window, { lateScene: img });
    }, full('rail'));
    await choose('koi');
    await expect.poll(() => files.has(full('koi'))).toBe(true);
  } finally { resume(); }
  await page.evaluate(() => (window as Window & {lateScene: HTMLImageElement}).lateScene.decode());
  await expect.poll(shown).toContain(full('koi'));
  await page.keyboard.press('Escape');
  await page.setViewportSize(size ? {width:844, height:390} : {width:390, height:844});
  const rotated = 'table-koi' + (size ? '' : '-tall') + '.webp';
  await expect.poll(() => files.has(rotated)).toBe(true);
  await expect.poll(shown).toContain(rotated);
  await page.setViewportSize({width:768, height:768});
  await expect(root).toHaveAttribute('data-orient', 'landscape');
  await expect.poll(shown, {timeout: 2500}).toContain('table-koi.webp');
  await expect(root).toHaveAttribute('data-skin', 'koi');
  await page.reload();
  await expect(root).toHaveAttribute('data-skin', 'koi');
});

test('桌景及材质下载失败仍能看到牌字、牌背、底色并出牌', async ({page}) => {
  await page.route(/\/assets\/(table-|stone-)/, r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-tiles', 'celadon');
    localStorage.setItem('mj-skin', 'moon');
  });
  await roomWithBots(page);
  expect(await page.locator('html').getAttribute('data-skin')).toBe('moon');
  expect(await page.locator('.bg').evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  for (const sel of ['.hand .t.can img','.opp-top .bk img']) {
    const el = page.locator(sel).first();
    await expect.poll(() => el.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    expect(await el.evaluate(i => getComputedStyle(i).backgroundImage)).toContain('gradient(');
  }
  const card = page.locator('.hand .t.can').first();
  const id = await card.getAttribute('data-id');
  await card.click();
  await page.locator('.hand .t.sel').click();
  await expect(page.locator('.hand .t[data-id="' + id + '"]')).toHaveCount(0);
});

test('八副牌正反、侧家和预览一致，厚边与外形有区别', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  await page.click('[data-act=settings]');
  const result = await page.evaluate(async () => {
    const shapes = new Set<string>(), edges = new Set<string>();
    const wrong: string[] = [];
    const style = (sel: string, pseudo?: string) => getComputedStyle(document.querySelector(sel)!, pseudo);
    for (const option of document.querySelectorAll<HTMLButtonElement>('[data-act=setFin]')) {
      option.click();
      const id = option.dataset.v!;
      const front = style('.hand .t img');
      const back = style('.opp-top .bk img');
      const art = (side: string) => '/assets/stone-' + id + '-' + side + '.webp';
      for (const side of ['face','back']) {
        const img = new Image();
        img.src = art(side);
        await img.decode();
      }
      if (![front, style('.fin.on .sample:not(.bk) img')].every(s => s.backgroundImage.includes(art('face'))) ||
          ![back, style('.fin.on .sample.bk img'), style('.opp-left .bk','::after'), style('.opp-right .bk','::after')]
            .every(s => s.backgroundImage.includes(art('back')) && s.pointerEvents === 'none')) wrong.push(id);
      shapes.add(front.borderRadius);
      edges.add(style('.hand .t','::before').backgroundImage);
    }
    return { shapes: shapes.size, edges: edges.size, wrong };
  });
  expect(result).toEqual({ shapes: 8, edges: 8, wrong: [] });
});

test('单选牌背不改正面，跨材质及刷新保留，切回随牌材后一起变', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  await page.click('[data-act=settings]');
  const root = page.locator('html');
  const choose = (v: string) => page.click('[data-act=setBack][data-v=' + v + ']');
  await choose('glacier');
  await expect(root).toHaveAttribute('data-tiles', 'ivory');
  await page.click('[data-act=setFin][data-v=bamboo]');
  await expect(root).toHaveAttribute('data-back', 'glacier');
  await expect(page.locator('[data-act=setBack][aria-pressed=true]')).toHaveCount(1);
  await page.reload();
  await expect(root).toHaveAttribute('data-back', 'glacier');
  await expect(root).toHaveAttribute('data-tiles', 'bamboo');
  const { width, height } = page.viewportSize()!;
  if (height > width && width < 600) await page.click('[data-act=keepPortrait]');
  await page.click('[data-act=settings]');
  await choose('match');
  await expect(root).toHaveAttribute('data-back', 'bamboo');
  await page.click('[data-act=setFin][data-v=amber]');
  await expect(root).toHaveAttribute('data-back', 'amber');
});

test('键盘打开设置后直接选牌，关闭回到原按钮', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  const gear = page.locator('.top [data-act=settings]');
  await gear.press('Enter');
  await expect(page.locator('.set-panel [data-act=closeOverlay]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-act=setSkin]').first()).toBeFocused();
  await page.locator('[data-act=setBack][data-v=pearl]').press('Enter');
  await page.keyboard.press('Escape');
  await expect(gear).toBeFocused();
});

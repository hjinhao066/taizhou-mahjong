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

test('六副牌正面、侧家和预览一致；底座与牌背是纯色，外形各有区别', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  await page.click('[data-act=settings]');
  const result = await page.evaluate(async () => {
    const shapes = new Set<string>(), bases = new Set<string>(), backs = new Set<string>();
    const wrong: string[] = [];
    const style = (sel: string, pseudo?: string) => getComputedStyle(document.querySelector(sel)!, pseudo);
    // 纯色：没有图片、没有重复条纹；只允许统一的高光和明暗渐变
    const plain = (s: CSSStyleDeclaration) => !/url\(|repeating-|radial-/.test(s.backgroundImage);
    const ids: string[] = [];
    for (const option of document.querySelectorAll<HTMLButtonElement>('[data-act=setFin]')) {
      option.click();
      const id = option.dataset.v!;
      ids.push(id);
      const front = style('.hand .t img');
      const face = '/assets/stone-' + id + '-face.webp';
      const img = new Image();
      img.src = face;
      await img.decode();
      const reverse = [style('.opp-top .bk img'), style('.fin.on .sample.bk img')];
      const sides = [style('.opp-left .bk','::after'), style('.opp-right .bk','::after')];
      const base = style('.hand .t','::before');
      if (![front, style('.fin.on .sample:not(.bk) img')].every(s => s.backgroundImage.includes(face)) ||
          ![...reverse, ...sides].every(s => plain(s) && s.pointerEvents === 'none') ||
          reverse[0].backgroundColor !== reverse[1].backgroundColor || !plain(base) ||
          base.backgroundColor === 'rgba(0, 0, 0, 0)') wrong.push(id);
      shapes.add(front.borderRadius);
      bases.add(base.backgroundColor);
      backs.add(reverse[0].backgroundColor);
    }
    return { ids, shapes: shapes.size, bases: bases.size, backs: backs.size, wrong };
  });
  expect(result).toEqual({ ids: ['ivory','pearl','porcelain','celadon','glacier','agate'], shapes: 6, bases: 6, backs: 6, wrong: [] });
  // 下架的两款不再出现；牌背是随牌材 + 八种纯色
  await expect(page.locator('[data-act=setFin][data-v=amber], [data-act=setFin][data-v=bamboo]')).toHaveCount(0);
  await expect(page.locator('[data-act=setBack]')).toHaveCount(9);
  await expect(page.locator('.back-row')).not.toContainText(/橘猫|紫贝|远山|盘龙|蓝星|竞速|月岭|绯樱/);
});

test('单选牌背不改正面，跨材质及刷新保留，切回随牌材后一起变', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  await page.click('[data-act=settings]');
  const root = page.locator('html');
  const choose = (v: string) => page.click('[data-act=setBack][data-v=' + v + ']');
  await choose('azure');
  await expect(root).toHaveAttribute('data-tiles', 'ivory');
  await page.click('[data-act=setFin][data-v=pearl]');
  await expect(root).toHaveAttribute('data-back', 'azure');
  await expect(page.locator('[data-act=setBack][aria-pressed=true]')).toHaveCount(1);
  await page.reload();
  await expect(root).toHaveAttribute('data-back', 'azure');
  await expect(root).toHaveAttribute('data-tiles', 'pearl');
  const { width, height } = page.viewportSize()!;
  if (height > width && width < 600) await page.click('[data-act=keepPortrait]');
  await page.click('[data-act=settings]');
  await choose('match');
  await expect(root).toHaveAttribute('data-back', 'violet');
  await page.click('[data-act=setFin][data-v=agate]');
  await expect(root).toHaveAttribute('data-back', 'wine');
  // 「随牌材」的色块跟着牌材变
  await expect(page.locator('[data-act=setBack][data-v=match] i')).toHaveAttribute('data-back', 'wine');
});

test('键盘打开设置后直接选牌，关闭回到原按钮', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await roomWithBots(page);
  const gear = page.locator('.top [data-act=settings]');
  await gear.press('Enter');
  await expect(page.locator('.set-panel [data-act=closeOverlay]')).toBeFocused();
  await page.keyboard.press('Tab');
  // 手牌大小三档和自定义滑杆排在桌景前，必须都能用键盘访问。
  for (const selector of ['small', 'normal', 'large'].map(v => `[data-act=setHandSize][data-v=${v}]`).concat('#hand-zoom', '#music-settings')) {
    await expect(page.locator(selector)).toBeFocused();
    await page.keyboard.press('Tab');
  }
  await expect(page.locator('[data-act=setSkin]').first()).toBeFocused();
  await page.locator('[data-act=setBack][data-v=bone]').press('Enter');
  await page.keyboard.press('Escape');
  await expect(gear).toBeFocused();
});

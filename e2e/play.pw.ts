// 出牌交互（老大 12-12）：单击只选中；双击打出；拖过阈值打出；拖回来不打；不是自己回合双击、拖动都不生效
// 以及：整局打到结算、英文模式扫描、观战看不到手牌。
import { expect, test } from '@playwright/test';
import { center, cjkLeft, doubleTap, dragTo, fastIfRemote, roomWithBots, sent, st, tap, trackSends, waitMyTurn } from './helpers';

// 新手教程默认关掉（单独有一条测它）
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!sessionStorage.getItem('tut-test')) localStorage.setItem('mj-tut-off', '1'); }); });

test('出牌：单击选中、拖回不打、拖过阈值打出、非本回合无效、双击打出', async ({ page }, info) => {
  await trackSends(page);
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  expect(await sent(page)).toBe(0);

  // 单击：只选中、抬起，不打
  await tap(page, '.hand .t.can >> nth=0');
  await expect(page.locator('.hand .t.sel')).toHaveCount(1);
  await page.waitForTimeout(450); // 隔开，免得和下一下算成双击
  expect(await sent(page)).toBe(0);

  // 拖一点再拖回手牌区松手：不打，牌回原位
  const a = await center(page, '.hand .t.can >> nth=2');
  await dragTo(page, a, { x: a.x + 10, y: a.y - a.h * 0.6 }, async () => {
    await expect(page.locator('.t.ghost')).toHaveCount(1);
    await expect(page.locator('.t.ghost.armed')).toHaveCount(0);
  });
  await page.waitForTimeout(300);
  expect(await sent(page)).toBe(0);
  await expect(page.locator('.t.ghost')).toHaveCount(0);
  expect((await st(page)).myTurn).toBe(true);

  // 拖进牌桌中间：过阈值时高亮、出现「松手打出」，松手打出
  const b = await center(page, '.hand .t.can >> nth=3');
  const board = await center(page, '.board');
  await dragTo(page, b, { x: board.x, y: board.y }, async () => {
    await expect(page.locator('.t.ghost.armed')).toHaveCount(1);
    await expect(page.locator('.board.drop-on')).toHaveCount(1);
    await expect(page.locator('.t.ghost .drop-tip')).toHaveText('松手打出');
  });
  await expect.poll(() => sent(page)).toBe(1);
  await expect.poll(async () => (await st(page)).myTurn).toBe(false);

  // 不是自己的回合：双击不打，给提示；拖出去松手不打，牌弹回，设成「下轮必打」（预打，老大 12-12），点取消收回
  await doubleTap(page, '.hand .t >> nth=0');
  await expect(page.locator('#toast.on')).toBeVisible();
  // 拖一张不是得的（得排在最前面，得不能预打，只会提示）
  const c = await center(page, '.hand .t:not(:has(.de)) >> nth=1');
  await dragTo(page, c, { x: board.x, y: board.y });
  await page.waitForTimeout(250);
  expect(await sent(page)).toBe(1);
  await expect(page.locator('.t.ghost')).toHaveCount(0);
  if (!(await st(page)).myTurn) {
    // 预打标记出来了；或者电脑出得快、已经轮到自己，预打那张 0.42 秒后被自动打出去了（发的出牌多了一条）
    await expect.poll(async () => (await page.locator('.hand .t.queued').count()) === 1 || (await sent(page)) > 1).toBe(true);
    // 取消预打。中途来了吃碰（单人局不限时，会一直等）预打条会让开：先点「过」再点取消；已经轮到自己、预打先打出去了也行
    for (let k = 0; k < 80 && await page.locator('.hand .t.queued').count(); k++) {
      const pass = page.locator('.actions [data-act="pass"]');
      if (await pass.isVisible().catch(() => false)) await pass.click({ timeout: 1000 }).catch(() => {});
      const x = page.locator('#predis [data-act="unqueue"]');
      if (await x.isVisible().catch(() => false)) await x.click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(100);
    }
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
  }
  await page.waitForTimeout(300);
  const base = await sent(page); // 1，或者预打抢先打出去了是 2

  // 双击：打出
  if (!(await waitMyTurn(page))) return; // 极少数情况别人已经胡了
  await doubleTap(page, '.hand .t.can >> nth=-1');
  await expect.poll(() => sent(page)).toBe(base + 1);
  // 等服务器回新状态、回合转走，否则下面读到的「轮到我」还是旧的
  await expect.poll(async () => (await st(page)).myTurn).toBe(false);

  // 桌面：选中以后按 Enter 打出
  if (info.project.name === 'desktop') {
    if (!(await waitMyTurn(page))) return;
    const d = await center(page, '.hand .t.can >> nth=0');
    await page.mouse.click(d.x, d.y);
    await expect(page.locator('.hand .t.sel')).toHaveCount(1);
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await expect.poll(() => sent(page)).toBe(base + 2);
  }
  await page.screenshot({ path: info.outputPath('table.png') });
});

test('整局打到结算：胡数番数、牌点、两两付款、四家合计 0', async ({ page }, info) => {
  await roomWithBots(page);
  for (;;) {
    const mine = await waitMyTurn(page, true, 180_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet .pay')).toBeVisible();
  const money = await page.evaluate(() => (window as any).__mj.view.game.result.money as number[]);
  expect(money.reduce((x, y) => x + y, 0)).toBe(0);
  await expect(page.locator('.pay tbody tr.st-row')).toHaveCount(4);
  await expect(page.locator('.sh-ai')).toHaveCount(0); // 全是不花钱的规则电脑：不显示用量
  await page.screenshot({ path: info.outputPath('settle.png'), fullPage: true });
  await page.click('[data-act="next"]');
  // 点了下一局直接开打，不弹掷骰窗口，只闪一下骰子
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__mj.view.handNo)).toBe(2);
});

test('13 张版：房主在房间里选 13 张，顶栏显示，起手 13/14 张，规则页说 4 组，整局打到结算', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '一局完整打完比较慢，只在桌面跑');
  await page.goto('/?lang=zh');
  // RULES v2 第 6 节上线（WHITE_SUB_13 打开）：首页卡片第 3 条后面补 13 张版的说法
  await expect(page.locator('.howto .howto-note')).toContainText('13 张版');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await fastIfRemote(page);
  await expect(page.locator('[data-act="tiles"][data-v="16"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-act="tiles"][data-v="13"]');
  await expect(page.locator('[data-act="tiles"][data-v="13"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-act="start"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.room .vtag')).toHaveText('13 张');
  const n = await page.evaluate(() => { const v = (window as any).__mj.view; return v.game.players[v.me].handCount + v.game.players[v.me].melds.length * 3; });
  expect([13, 14]).toContain(n);
  await page.click('[data-act="rules"]');
  await expect(page.locator('.rules-body')).toContainText('4 组（顺子、刻子或杠）加 1 对将，胡的时候 14 张');
  // 13 张房间：白板不当花，顶替得原来那张牌；谁都没亮白板
  await expect(page.locator('.rules-body')).toContainText('白板不当花');
  await expect(page.locator('.rules-body')).not.toContainText('白板是花');
  expect(await page.evaluate(() => (window as any).__mj.view.game.players.map((p: any) => (p.flowers ?? []).length))).toEqual([0, 0, 0, 0]);
  await page.click('[data-act="closeOverlay"]');
  for (;;) {
    const mine = await waitMyTurn(page, true, 180_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet .pay')).toBeVisible();
  const money = await page.evaluate(() => (window as any).__mj.view.game.result.money as number[]);
  expect(money.reduce((x, y) => x + y, 0)).toBe(0);
});

test('无赖子版：房主选「得：无」，顶栏标无赖子，不显示得牌位，规则页按无赖子说，整局打完结算里没有得的番', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '一局完整打完比较慢，只在桌面跑');
  await page.goto('/?lang=zh');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await fastIfRemote(page);
  await expect(page.locator('[data-act="wilds"][data-v="1"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-act="wilds"][data-v="0"]');
  await expect(page.locator('[data-act="wilds"][data-v="0"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-act="start"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.room .vtag.nw')).toHaveText('无赖子');
  await expect(page.locator('.dehd')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__mj.view.game.deKind)).toBe(-1);
  await page.click('[data-act="rules"]');
  await expect(page.locator('.rules-body')).toContainText('这桌是无赖子版');
  for (const tb of await page.locator('.rules-body table').allInnerTexts()) expect(tb).not.toMatch(/自摸得|得还原|张得/);
  await page.click('[data-act="closeOverlay"]');
  for (;;) {
    const mine = await waitMyTurn(page, true, 180_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet .pay')).toBeVisible();
  const txt = await page.locator('.sheet').first().innerText();
  expect(txt).not.toMatch(/无得|张得|得还原|自摸得/);
  await page.screenshot({ path: info.outputPath('nowilds-settle.png') });
});

test('英文模式：除牌面、风字、图例外没有中文', async ({ page }, info) => {
  test.skip(info.project.name === 'phone-landscape', '横屏和桌面同一套文字，跑竖屏和桌面就够');
  await page.goto('/?lang=en');
  expect(await cjkLeft(page)).toEqual([]);
  await page.click('[data-act="rules"]');
  await expect(page.locator('.legend')).toBeVisible();
  expect(await cjkLeft(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('en-rules.png') });
  await page.click('[data-act="closeOverlay"]');
  await page.evaluate((n) => localStorage.setItem('mj-name', n), 'Ann');
  await page.click('[data-act=\"quick\"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  for (let i = 0; i < 3; i++) { await page.locator('[data-act="addBot"]').first().click(); await expect(page.locator('[data-act="addBot"]')).toHaveCount(2 - i); }
  expect(await cjkLeft(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('en-lobby.png') });
  await fastIfRemote(page);
  await page.click('[data-act="start"]');
  await expect(page.locator('.callout.k-dice')).toBeVisible();
  expect(await cjkLeft(page)).toEqual([]);
  if (info.project.name === 'phone-portrait') await page.click('[data-act="keepPortrait"]');
  await page.screenshot({ path: info.outputPath('en-dice.png') });
  await waitMyTurn(page);
  expect(await cjkLeft(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('en-table.png') });
  await page.click('[data-act="chat"]');
  expect(await cjkLeft(page)).toEqual([]);
  await page.click('[data-act="closeOverlay"]');
  for (;;) {
    const mine = await waitMyTurn(page, true, 180_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet .pay')).toBeVisible();
  expect(await cjkLeft(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('en-settle.png'), fullPage: true });
});

test('观战：看不到任何人的手牌、不能操作，显示观战中和人数', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  await roomWithBots(page);
  const code = await page.evaluate(() => (window as any).__mj.view.code as string);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const w = await ctx.newPage();
  await w.goto(`/?room=${code}&watch=1&lang=zh`);
  await expect(w.locator('.watching')).toContainText('观战中');
  await expect(w.locator('.watching .num')).toHaveText('1');
  const leak = await w.evaluate(() => {
    const v = (window as any).__mj.view;
    return v.game.players.some((p: any) => p.hand !== null) || v.game.legal !== null || v.game.drawn !== -1;
  });
  expect(leak).toBe(false);
  await expect(w.locator('.hand .t img:not([src$="back.svg"])')).toHaveCount(0);
  await expect(w.locator('[data-act="chat"]')).toHaveCount(0);
  await expect(page.locator('.watching .num')).toHaveText('1');
  await w.screenshot({ path: info.outputPath('watch.png') });
  await ctx.close();
});

test('两个真人 + 两个电脑：邀请链接加入，各看各的手牌，打完一局', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  await page.goto('/?lang=zh');
  await page.evaluate((n) => localStorage.setItem('mj-name', n), 'Host');
  await page.click('[data-act=\"quick\"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code as string);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => { localStorage.setItem('mj-name', 'Guest'); localStorage.setItem('mj-tut-off', '1'); });
  await p2.goto(`/?room=${code}&lang=en`); // 邀请链接直接进房，不用先填名字
  await expect(p2.locator('.seat-list')).toBeVisible();
  await expect(page.locator('.seat-row .who', { hasText: 'Guest' })).toBeVisible();
  for (let i = 0; i < 2; i++) { await page.locator('[data-act="addBot"]').first().click(); await expect(page.locator('[data-act="addBot"]')).toHaveCount(1 - i); }
  await fastIfRemote(page);
  await page.click('[data-act="start"]');
  for (const p of [page, p2]) await expect(p.locator('.hand .t').first()).toBeVisible();
  // 各自只看得到自己的手牌
  const views = await Promise.all([page, p2].map((p) => p.evaluate(() => {
    const v = (window as any).__mj.view;
    return v.game.players.map((x: any, i: number) => (i === v.me ? x.hand !== null : x.hand === null));
  })));
  for (const v of views) expect(v.every(Boolean)).toBe(true);
  // 两人轮流出牌直到结束
  const loop = async (p: typeof page) => {
    for (;;) {
      const mine = await waitMyTurn(p, true, 180_000);
      if (!mine) return;
      await doubleTap(p, '.hand .t.can >> nth=-1');
      await p.waitForTimeout(150);
    }
  };
  await Promise.all([loop(page), loop(p2)]);
  await expect(page.locator('.sheet .pay')).toBeVisible();
  await expect(p2.locator('.sheet .pay')).toBeVisible();
  expect(await cjkLeft(p2)).toEqual([]); // 同桌一个中文一个英文
  await p2.screenshot({ path: info.outputPath('guest-en.png'), fullPage: true });
  await ctx.close();
});

test('快捷语：25 句（22 句 + 赖子梗 3 句）、气泡、付费 TTS 预录的真人配音按语言放', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  const got: string[] = [];
  page.on('response', (r) => { const m = /\/voice\/(zh|en)\/(m1|m2|f1|f2)\/(p\d+)\.mp3$/.exec(r.url()); if (m && r.status() === 200) got.push(m[1] + ':' + m[3]); });
  for (const lang of ['zh', 'en'] as const) {
    await roomWithBots(page, lang);
    await page.click('[data-act="chat"]');
    await expect(page.locator('.chat-panel [data-act="say"]')).toHaveCount(25);
    const want = lang === 'zh' ? '再来一局' : 'One more round!';
    await page.locator('.chat-panel [data-act="say"]').nth(13).click();
    await expect(page.locator('.bubble').filter({ hasText: want })).toBeVisible();
    await expect.poll(() => got.includes(lang + ':p13')).toBe(true);
    await page.evaluate(() => localStorage.removeItem('mj-lang'));
  }
});

test('赖子梗快捷语 p25–p27（老大 12-14）：菜单里排在最后，选了出气泡、按语言放配音，没有一个 404', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑');
  const got: string[] = [], bad: string[] = [];
  page.on('response', (r) => {
    if (!r.url().includes('/voice/')) return;
    if (r.status() !== 200) bad.push(r.status() + ' ' + r.url());
    const m = /\/voice\/(zh|en)\/(m1|m2|f1|f2)\/(p\d+)\.mp3$/.exec(r.url()); if (m) got.push(m[1] + ':' + m[3]);
  });
  page.on('requestfailed', (r) => { if (r.url().includes('/voice/')) bad.push('failed ' + r.url()); });
  const TEXT = {
    zh: ['我靠，怎么一个赖子都没有！', '不好意思，赖子全跑我这儿来了～', '起手就听牌，不好意思啦！'],
    en: ['Seriously? Not a single wild!', 'Sorry, all the wilds came running to me~', 'Ready to win off the deal. Sorry, not sorry!'],
  };
  for (const lang of ['zh', 'en'] as const) {
    await roomWithBots(page, lang);
    await page.click('[data-act="chat"]');
    const items = page.locator('.chat-panel [data-act="say"]');
    await expect(items).toHaveCount(25);
    expect(await items.evaluateAll((els) => els.slice(-3).map((e) => (e as HTMLElement).dataset.i))).toEqual(['25', '26', '27']);
    expect(await items.evaluateAll((els) => els.slice(-3).map((e) => e.textContent))).toEqual(TEXT[lang]);
    const pick = lang === 'zh' ? 26 : 27;
    await page.locator(`.chat-panel [data-act="say"][data-i="${pick}"]`).click();
    await expect(page.locator('.bubble').filter({ hasText: TEXT[lang][pick - 25] })).toBeVisible();
    await expect.poll(() => got.includes(`${lang}:p${pick}`)).toBe(true);
    await page.evaluate(() => localStorage.removeItem('mj-lang'));
  }
  expect(bad).toEqual([]);
});

test('布局：顶栏房间信息不被对家盖住，名牌不出屏；电脑性格不重复、头像按性格', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑（里面自己切尺寸）');
  await roomWithBots(page, 'en');
  const personas: string[] = await page.evaluate(() => (window as any).__mj.view.seats.filter((x: any) => x?.ai).map((x: any) => x.ai.persona));
  expect(new Set(personas).size).toBe(personas.length);
  await waitMyTurn(page);
  for (const [w, h] of [[800, 600], [900, 600], [1024, 600], [1280, 720], [844, 390], [667, 375], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const b = (s: string) => document.querySelector(s)?.getBoundingClientRect();
      return { room: b('.top .room')!.right, top: b('.opp-top .plate')!, icons: b('.top .icons')!.left, left: b('.opp-left .plate')!.left, right: b('.opp-right .plate')!.right, W: innerWidth, portrait: innerHeight > innerWidth };
    });
    if (!r.portrait) {
      expect(r.top.left, `${w}x${h} 对家名牌压到房间信息`).toBeGreaterThanOrEqual(r.room);
      expect(r.top.right, `${w}x${h} 对家名牌压到图标`).toBeLessThanOrEqual(r.icons);
    }
    expect(r.left, `${w}x${h} 上家名牌出屏`).toBeGreaterThanOrEqual(0);
    expect(r.right, `${w}x${h} 下家名牌出屏`).toBeLessThanOrEqual(r.W);
  }
});

test('一键开始：首页不用起名，开始时空位自动补电脑；出牌速度默认慢；吃碰杠有中间大字', async ({ page }, info) => {
  const voice: number[] = [];
  page.on('response', (r) => { if (r.url().includes('/voice/')) voice.push(r.status()); });
  await page.goto('/?lang=zh');
  await expect(page.locator('#name')).toHaveCount(0);
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const myName = await page.locator('.seat-row.mine .who').textContent();
  expect(myName).toMatch(/^玩家\d{3}$/);
  await expect(page.locator('[data-act="pace"].seg.on')).toHaveText('慢');
  await page.screenshot({ path: info.outputPath('quick-lobby.png') });
  // 房主能切速度（服务器要认这条消息）
  await page.click('[data-act="pace"][data-v="fast"]');
  await expect(page.locator('[data-act="pace"].seg.on')).toHaveText('快');
  await page.click('[data-act="pace"][data-v="slow"]');
  await expect(page.locator('[data-act="pace"].seg.on')).toHaveText('慢');
  await page.click('[data-act="start"]');
  await expect(page.locator('.callout.k-dice')).toBeVisible();
  await expect(page.locator('.veil')).toHaveCount(0);
  // 手机竖着拿：提示横过来；横屏和桌面不提示
  if (info.project.name === 'phone-portrait') {
    await expect(page.locator('.rotate')).toBeVisible();
    await page.click('[data-act="keepPortrait"]');
  }
  await expect(page.locator('.rotate')).toHaveCount(0);
  const seats = await page.evaluate(() => (window as any).__mj.view.seats.map((x: any) => (x ? (x.bot ? 'bot' : 'me') : null)));
  expect(seats.filter((x: string | null) => x === 'bot')).toHaveLength(3);
  expect(await page.evaluate(() => (window as any).__mj.view.pace)).toBe('slow');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  // 点过屏幕以后声音是开着的（iPad 要手指抬起才算点，之前只在按下时试一次，一直没声）
  await expect.poll(() => page.evaluate(() => (window as any).__mjAudio().state)).toBe('running');
  // 右上角两个声音开关（背景音乐、打牌声音），默认开，点了能关
  await expect(page.locator('.ib.snd[aria-pressed="true"]')).toHaveCount(2);
  await page.click('[data-act="music"]');
  await expect(page.locator('[data-act="music"]')).toHaveAttribute('aria-pressed', 'false');
  await page.click('[data-act="music"]');
  await expect(page.locator('[data-act="music"]')).toHaveAttribute('aria-pressed', 'true');
  // 真人配音文件预先拉下来了（吃碰杠胡自摸）
  await expect.poll(() => voice.length).toBeGreaterThanOrEqual(5);
  expect(voice.every((x) => x === 200)).toBe(true);
  // 得（赖子）在顶栏左上，不在牌桌中间
  await expect(page.locator('.top .dehd')).toBeVisible();
  await expect(page.locator('.board .deslot')).toHaveCount(0);
  // 横幅：碰（借测试钩子直接放一次），2 秒内自己消失
  const bot = await page.evaluate(() => (window as any).__mj.view.seats.findIndex((x: any) => x?.bot));
  await page.evaluate((s) => (window as any).__mjCallout('peng', s), bot);
  await expect(page.locator('.callout .co-word')).toHaveText('碰');
  await expect(page.locator('.callout .co-who')).toContainText('·');
  await page.waitForTimeout(350);
  await page.screenshot({ path: info.outputPath('callout.png') });
  await expect(page.locator('.callout')).toHaveCount(0, { timeout: 3000 });
});

test('新手教程：第一次进房间弹出，能翻页，勾「下次不再显示」后再进不弹；规则里能重新打开', async ({ page }, info) => {
  test.skip(info.project.name === 'phone-portrait', '竖屏手机会先提示横过来');
  await page.addInitScript(() => { sessionStorage.setItem('tut-test', '1'); });
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.removeItem('mj-tut-off'));
  await page.reload(); // 页面启动时读「不再显示」的存档，清掉后重进一次
  await page.click('[data-act="quick"]');
  await expect(page.locator('.sheet.tut')).toBeVisible();
  await expect(page.locator('.sheet.tut h2')).toContainText('怎么赢');
  for (let i = 0; i < 5; i++) await page.click('[data-act="tutNext"]');
  await expect(page.locator('.sheet.tut h2')).toContainText('小窍门');
  await page.click('.tut-off input');
  await expect(page.locator('.tut-off input')).toBeChecked();
  await page.click('.tut-btns [data-act="tutClose"]');
  await expect(page.locator('.sheet.tut')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('mj-tut-off'))).toBe('1');
  await page.reload();
  await expect(page.locator('.seat-list')).toBeVisible();
  await expect(page.locator('.sheet.tut')).toHaveCount(0);
});

test('电脑主动说话：英文模式下气泡是英文；声音关了气泡照样显示', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑一次');
  await page.route(/\.mp3($|\?)/, (r) => r.abort()); // 不拉配音，省流量
  await page.addInitScript(() => localStorage.setItem('mj-sound2', '0'));
  await roomWithBots(page, 'en');
  // 等任何一个电脑开口（每人每局 2–3 句，全桌隔 6–8 秒）
  const b = page.locator('.bubble').first();
  await expect(b).toBeVisible({ timeout: 90_000 });
  const text = await b.innerText();
  expect(text.trim().length).toBeGreaterThan(0);
  expect(/[㐀-鿿]/.test(text)).toBe(false);
});

// 老大 12-12 iPad 实测：拖牌时第二根手指落下，第一张的拖影（带「松手打出」）孤零零挂在屏幕上，回到房间页还在
test('拖牌时第二根手指落下：不留悬浮拖影；拖到一半切到后台也收掉', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑（用合成 PointerEvent 模拟两根手指）');
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  const ghosts = () => page.evaluate(() => document.querySelectorAll('body > .t.ghost > .drop-tip').length);
  const fire = (type: string, id: number, x: number, y: number, sel = '.hand .t[data-id] >> nth=0') =>
    page.locator(sel).first().evaluate((el, a) => {
      const target = a.type === 'pointerdown' ? el : document;
      target.dispatchEvent(new PointerEvent(a.type, { bubbles: true, cancelable: true, pointerId: a.id, pointerType: 'touch', isPrimary: a.id === 1, clientX: a.x, clientY: a.y, buttons: a.type === 'pointerup' ? 0 : 1 }));
    }, { type, id, x, y });
  const box = (await page.locator('.hand .t[data-id]').first().boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  // 第一根手指按住往上拖，出现拖影
  await fire('pointerdown', 1, x, y);
  await fire('pointermove', 1, x, y - 30);
  await fire('pointermove', 1, x, y - 60);
  expect(await ghosts()).toBe(1);
  // 第二根手指落在另一张牌上再抬起；第一根手指的抬起事件丢了（iPad 上常见）
  await fire('pointerdown', 2, x + box.width, y, '.hand .t[data-id] >> nth=1');
  await fire('pointerup', 2, x + box.width, y);
  await page.waitForTimeout(400);
  expect(await ghosts()).toBe(0);

  // 再拖一张拖到一半，不松手直接离开牌局回首页：拖影也要收掉
  await fire('pointerdown', 3, x, y);
  await fire('pointermove', 3, x, y - 30);
  await fire('pointermove', 3, x, y - 60);
  expect(await ghosts()).toBe(1);
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  expect(await ghosts()).toBe(0);
});

// 老大 12-12 iPad：双击出牌整页会抖（Safari 双击放大再弹回）。全页 touch-action: manipulation，dblclick 默认行为拦掉
test('双击不触发页面放大：全页 manipulation，牌上的 dblclick 默认行为被拦', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只在桌面跑（查样式和事件，不靠真机）');
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  const r = await page.evaluate(() => {
    const ta = (el: Element | null) => (el ? getComputedStyle(el).touchAction : '');
    const ev = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    document.querySelector('.hand .t[data-id]')!.dispatchEvent(ev);
    return { html: ta(document.documentElement), body: ta(document.body), app: ta(document.querySelector('#app')), tile: ta(document.querySelector('.hand .t[data-id]')), prevented: ev.defaultPrevented };
  });
  expect(r).toEqual({ html: 'manipulation', body: 'manipulation', app: 'manipulation', tile: 'none', prevented: true });
});

// 老大 12-12：①上家打出能吃的牌，手里能吃的牌全呼吸，直接点手里的牌选吃法；能碰能杠也亮
// ②预打（铁打）：没轮到时长按或拖出一张设成「下轮必打」，轮到时按条件自动打出
// 做法同 chi-pick.pw.ts：在真实牌局里冻住服务器推送，自己造局面，动作只记下不真发
import { expect, test, type Page } from '@playwright/test';
import { isTouch, roomWithBots, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-hint-off', '1');
    const w = window as any;
    w.__hold = false; w.__fake = false; w.__acts = [];
    const send0 = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) {
      if (typeof d === 'string' && d.includes('"act"')) w.__acts.push(JSON.parse(d).a);
      if (w.__hold && typeof d === 'string' && d.includes('"act"')) return;
      return send0.call(this, d);
    };
    const Orig = WebSocket;
    class W extends Orig {
      constructor(u: string | URL, p?: string | string[]) {
        super(u, p); w.__ws = this;
        this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state' && !w.__fake) w.__last = m; } catch { /* ping */ } });
      }
      set onmessage(fn: any) { super.onmessage = (e: MessageEvent) => { if (w.__hold && !w.__fake) return; fn(e); }; }
      get onmessage() { return super.onmessage; }
    }
    (window as any).WebSocket = W;
  });
});

const id = (k: number, i = 0) => k * 4 + i;
const T = (n: number) => 8 + n; // n 条
const NAN = 28; // 南风
// 上家打七条；手里 五六八九条 + 两张南风 + 其余
const HAND = [id(T(5)), id(T(6)), id(T(8)), id(T(9)), id(NAN), id(NAN, 1), id(0), id(1), id(2), id(4), id(4, 1), id(20), id(21), id(22), id(31), id(31, 1)];
const CHI = [[id(T(5)), id(T(6))], [id(T(6)), id(T(8))], [id(T(8)), id(T(9))]];

interface Fake { phase: string; turn: 'me' | 'left' | 'top'; hand?: number[]; drawn?: number; discard?: number | null; legal?: any; deKind?: number; melds?: any[]; opp?: { left?: any[]; top?: any[] }; rivers?: { top?: number[]; right?: number[] } }
/** 冻住推送，推一个造出来的局面 */
async function push(page: Page, f: Fake) {
  await page.evaluate((f) => {
    const w = window as any;
    w.__hold = true;
    const m = structuredClone(w.__last);
    const g = m.game, me = m.me;
    const seat = { me, left: (me + 3) % 4, top: (me + 2) % 4 }[f.turn];
    const hand = f.hand ?? g.players[me].hand;
    g.players[me].hand = hand; g.players[me].handCount = hand.length; g.players[me].melds = f.melds ?? [];
    if (f.opp?.left) g.players[(me + 3) % 4].melds = f.opp.left;
    if (f.opp?.top) g.players[(me + 2) % 4].melds = f.opp.top;
    if (f.rivers?.top) g.players[(me + 2) % 4].discards = f.rivers.top;
    if (f.rivers?.right) g.players[(me + 1) % 4].discards = f.rivers.right;
    g.phase = f.phase; g.turn = seat; g.drawn = f.drawn ?? -1;
    g.discard = f.discard != null ? { seat, tile: f.discard } : null;
    if (f.discard != null) g.players[seat].discards = [...g.players[seat].discards.filter((x: number) => x !== f.discard), f.discard]; // 打出的那张在他的牌河最后
    g.rob = null;
    g.deKind = f.deKind ?? 33;
    g.legal = f.legal ?? null;
    g.waiting = f.phase === 'claim' ? [me] : [];
    g.deadline = 15000; g.seq = (w.__seq = (w.__seq ?? g.seq) + 1);
    w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
  }, f);
}
const claimChi = (page: Page) => push(page, { phase: 'claim', turn: 'left', hand: HAND, discard: id(T(7), 3), legal: { discard: [], hu: false, gangs: [], claim: { hu: false, peng: false, gang: false, chi: CHI }, responded: false } });
const othersTurn = (page: Page, hand = HAND, deKind = 33) => push(page, { phase: 'play', turn: 'top', hand, deKind });
const myTurn = (page: Page, hand: number[], drawn: number, legal: any = {}) =>
  push(page, { phase: 'play', turn: 'me', hand, drawn, legal: { discard: hand.slice(), hu: false, gangs: [], ...legal } });
const acts = (page: Page, type: string) => page.evaluate((t) => (window as any).__acts.filter((a: any) => a.type === t), type);
const kindsOf = (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.id) >> 2).sort((a, b) => a - b));
const tile = (page: Page, tid: number) => page.locator(`.hand .t[data-id="${tid}"]`);

async function tapTile(page: Page, tid: number) {
  const b = (await tile(page, tid).boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (page.viewportSize()!.width < 900 && (await isTouch(page))) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}
/** 长按 0.65 秒，手指不动 */
async function longPress(page: Page, tid: number) {
  const b = (await tile(page, tid).boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (await isTouch(page)) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
  }
  await page.waitForTimeout(450); // 隔开，下一下不和这一下凑成双击
}

async function start(page: Page, lang: 'zh' | 'en' = 'zh') {
  await roomWithBots(page, lang);
  expect(await waitMyTurn(page)).toBe(true);
}

test.describe('吃碰提示', () => {
  test('上家打七条：手里五六八九条都呼吸，桌上七条高亮带提示；点九条直接吃 789', async ({ page }) => {
    await start(page);
    await claimChi(page);
    await expect(page.locator('.hand .t.cl-can')).toHaveCount(4);
    expect(await kindsOf(page, '.hand .t.cl-can')).toEqual([T(5), T(6), T(8), T(9)]);
    expect(await page.locator('.hand .t.cl-can img').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('cl-breathe');
    await expect(page.locator('.claim-note')).toHaveText('上家打出');
    await expect(page.locator('.claim-note .t img')).toHaveAttribute('alt', '七条');
    await expect(page.locator('.t.claim')).toHaveCount(1);
    await tapTile(page, id(T(9)));
    expect(await acts(page, 'chi')).toEqual([{ type: 'chi', tiles: CHI[2] }]);
  });

  test('点八条：678、789 二选一，六条九条亮出来；点六条吃 678', async ({ page }, info) => {
    await start(page);
    await claimChi(page);
    await tapTile(page, id(T(8)));
    expect(await acts(page, 'chi')).toEqual([]);
    await expect(page.locator('.hand .t.cl-first')).toHaveCount(1);
    expect(await kindsOf(page, '.hand .t.cl-opt')).toEqual([T(6), T(9)]);
    await page.screenshot({ path: info.outputPath('chi-pick-two.png') });
    await tapTile(page, id(T(6)));
    expect(await acts(page, 'chi')).toEqual([{ type: 'chi', tiles: CHI[1] }]);
  });

  test('弹层 1/2/3 照样能用；点「过」高亮全部消失；别人回合没有高亮', async ({ page }) => {
    await start(page);
    await claimChi(page);
    await page.click('.actions [data-act="chi"]');
    await expect(page.locator('.chi-pick button[data-i]')).toHaveCount(3);
    await page.click('.chi-pick [data-act="chiBack"]');
    await page.click('.actions [data-act="pass"]');
    await expect(page.locator('.hand .t.cl-can, .hand .t.cl-opt, .hand .t.cl-first')).toHaveCount(0);
    expect(await acts(page, 'pass')).toHaveLength(1);
    await othersTurn(page);
    await expect(page.locator('.hand .t.cl-can')).toHaveCount(0);
  });

  test('能碰：手里那两张也呼吸；点它们不会乱发动作', async ({ page }) => {
    await start(page);
    await push(page, { phase: 'claim', turn: 'top', hand: HAND, discard: id(NAN, 2), legal: { discard: [], hu: false, gangs: [], claim: { hu: false, peng: true, gang: false, chi: [] }, responded: false } });
    expect(await kindsOf(page, '.hand .t.cl-can')).toEqual([NAN, NAN]);
    await tapTile(page, id(NAN));
    expect((await page.evaluate(() => (window as any).__acts)).length).toBe(0);
  });

  test('关掉动画：不呼吸，静态描边', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    await claimChi(page);
    const img = page.locator('.hand .t.cl-can img').first();
    expect(await img.evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    expect(await img.evaluate((e) => getComputedStyle(e).boxShadow)).not.toBe('none');
  });
});

test.describe('预打', () => {
  test('长按设定：有标记和提示条，再长按取消；点提示条「取消」也能取消；换一张就换成那张', async ({ page }, info) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    await expect(page.locator('.hand .t.queued')).toHaveCount(1);
    await expect(tile(page, id(NAN))).toHaveClass(/queued/);
    await expect(page.locator('.hand .t.queued .qtag')).toHaveText('预打');
    await expect(page.locator('#predis')).toContainText('下轮自动打出 南风');
    await page.screenshot({ path: info.outputPath('queued.png') });
    await longPress(page, id(NAN));
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
    await expect(page.locator('#predis')).toBeHidden();
    await longPress(page, id(NAN));
    await longPress(page, id(0));
    await expect(page.locator('.hand .t.queued')).toHaveCount(1);
    await expect(tile(page, id(0))).toHaveClass(/queued/);
    await page.click('#predis [data-act="unqueue"]');
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
    expect(await acts(page, 'discard')).toEqual([]);
  });

  test('摸到别的牌：放完摸牌动画后自动打出预选那张', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    const hand = [...HAND, id(5)];
    await myTurn(page, hand, id(5));
    await page.waitForTimeout(150);
    expect(await acts(page, 'discard')).toEqual([]); // 先让人看清摸到了什么
    await expect.poll(() => acts(page, 'discard'), { timeout: 2000 }).toEqual([{ type: 'discard', tile: id(NAN) }]);
  });

  test('摸到同一种牌：取消预打，不打，提示', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    await myTurn(page, [...HAND, id(NAN, 2)], id(NAN, 2));
    await expect(page.locator('.toast')).toContainText('摸到南风，已取消预打');
    await page.waitForTimeout(900);
    expect(await acts(page, 'discard')).toEqual([]);
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
  });

  test('能自摸：不自动打，胡的按钮出来，标记保留；能杠也一样', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    await myTurn(page, [...HAND, id(5)], id(5), { hu: true });
    await page.waitForTimeout(900);
    expect(await acts(page, 'discard')).toEqual([]);
    await expect(page.locator('.actions [data-act="hu"]')).toBeVisible();
    await expect(page.locator('.hand .t.queued')).toHaveCount(1);
    // 真能暗杠：手里已经三张五万、摸到第四张（一对加一张是成刻，那条按「成组取消」，见下一条）
    await myTurn(page, [...HAND, id(4, 2), id(4, 3)], id(4, 3), { gangs: [4] });
    await page.waitForTimeout(900);
    expect(await acts(page, 'discard')).toEqual([]);
    await expect(page.locator('.hand .t.queued')).toHaveCount(1);
  });

  test('摸到能和手里的牌成组的牌（一对五万再摸五万成刻）：取消预打，不打，提示', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    await myTurn(page, [...HAND, id(4, 2)], id(4, 2));
    await expect(page.locator('.toast')).toContainText('摸到能成组的牌，预打已取消');
    await page.waitForTimeout(900);
    expect(await acts(page, 'discard')).toEqual([]);
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
  });

  test('得（赖子）不能预选', async ({ page }) => {
    await start(page);
    await othersTurn(page, HAND, NAN); // 这局南风是得
    await longPress(page, id(NAN));
    await expect(page.locator('.toast')).toContainText('得（赖子）不能打');
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
  });

  test('碰牌时用掉了预选那张：自动取消，不打', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    // 碰南风：手里两张南风用掉，轮到自己打
    const after = HAND.filter((x) => x !== id(NAN) && x !== id(NAN, 1));
    await push(page, { phase: 'play', turn: 'me', hand: after, melds: [{ type: 'peng', tiles: [id(NAN), id(NAN, 1), id(NAN, 2)] }], legal: { discard: after.slice(), hu: false, gangs: [] } });
    await page.waitForTimeout(900);
    expect(await acts(page, 'discard')).toEqual([]);
    await expect(page.locator('.hand .t.queued')).toHaveCount(0);
    await expect(page.locator('#predis')).toBeHidden();
  });

  test('没轮到时拖出手牌区松手 = 预打（不打）；英文提示', async ({ page }) => {
    await start(page, 'en');
    await othersTurn(page);
    const b = (await tile(page, id(NAN)).boundingBox())!;
    const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const board = (await page.locator('.board').boundingBox())!;
    const to = { x: board.x + board.width / 2, y: board.y + board.height / 2 };
    if (await isTouch(page)) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }] }); await page.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 10 }); await page.mouse.up();
    }
    await expect(page.locator('.hand .t.queued')).toHaveCount(1);
    await expect(page.locator('.hand .t.queued .qtag')).toHaveText('Queued');
    await expect(page.locator('#predis')).toContainText('Auto-discard next turn: South');
    expect(await acts(page, 'discard')).toEqual([]);
  });
});

test.describe('找虫第二轮', () => {
  test('预打后来了吃碰：预打提示条让开，吃碰过按钮点得到', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    await expect(page.locator('#predis')).toBeVisible();
    await claimChi(page);
    await expect(page.locator('#predis')).toBeHidden();
    await expect(page.locator('.hand .t.queued')).toHaveCount(1); // 标记还在
    for (const act of ['chi', 'pass']) {
      const b = (await page.locator(`.actions [data-act="${act}"]`).boundingBox())!;
      const top = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement)?.closest('[data-act]')?.getAttribute('data-act'), [b.x + b.width / 2, b.y + b.height / 2]);
      expect(top).toBe(act);
    }
  });

  test('快捷语面板开着时来了吃碰：面板不盖动作按钮', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await page.click('.me .chatb');
    await expect(page.locator('.chat-panel')).toBeVisible();
    await claimChi(page);
    const p = (await page.locator('.chat-panel').boundingBox())!;
    for (const b of await page.locator('.actions .ab').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }))) {
      const ov = Math.min(p.x + p.width, b[2]) - Math.max(p.x, b[0]) > 1 && Math.min(p.y + p.height, b[3]) - Math.max(p.y, b[1]) > 1;
      expect(ov, '面板盖住动作按钮').toBe(false);
    }
  });

  test('能胡又能吃：点手里的牌不直接吃（免得误触丢胡），胡按钮还在', async ({ page }) => {
    await start(page);
    await push(page, { phase: 'claim', turn: 'left', hand: HAND, discard: id(T(7), 3), legal: { discard: [], hu: false, gangs: [], claim: { hu: true, peng: false, gang: false, chi: CHI }, responded: false } });
    await tapTile(page, id(T(9)));
    await page.waitForTimeout(200);
    expect(await acts(page, 'chi')).toEqual([]);
    await expect(page.locator('.actions [data-act="hu"]')).toBeVisible();
  });

  test('预打等出牌的 0.4 秒里自己打了别的牌：只打一张', async ({ page }) => {
    await start(page);
    await othersTurn(page);
    await longPress(page, id(NAN));
    const hand = [...HAND, id(5)];
    await myTurn(page, hand, id(5));
    // 自己马上双击摸到的那张
    const b = (await tile(page, id(5)).boundingBox())!;
    if (await isTouch(page)) { await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(80); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }
    else await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(900);
    expect(await acts(page, 'discard')).toEqual([{ type: 'discard', tile: id(5) }]);
  });
});

// 老大 12-13：吃按从小到大排、吃进来那张横放；暗杠三背一正；上一张打的牌标记换成醒目的橙红
test.describe('牌组摆法和上一张标记', () => {
  const took = id(T(4), 2);
  const chi = { type: 'chi', kind: T(4), tiles: [id(T(5)), id(T(6)), took], from: 0, claimed: took };
  const peng = { type: 'peng', kind: 0, tiles: [id(0), id(0, 1), id(0, 2)], from: 0, claimed: id(0, 2) };
  const agang = { type: 'agang', kind: 31, tiles: [id(31), id(31, 1), id(31, 2), id(31, 3)], from: -1, claimed: -1 };
  const hidden = { type: 'agang', kind: -1, tiles: [-1, -1, -1, -1], from: -1, claimed: -1 };

  test('吃：从小到大，吃进来那张横放；碰照旧；暗杠自己看三背一正、别人看全背面；侧家吃进来那张竖起来', async ({ page }, info) => {
    await start(page);
    await push(page, { phase: 'play', turn: 'top', hand: HAND.slice(0, 7), melds: [chi, peng, agang], opp: { left: [chi, hidden], top: [chi] } });
    const me = page.locator('.me .meld.chi .t');
    expect(await me.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.id)))).toEqual([took, id(T(5)), id(T(6))]);
    expect(await me.evaluateAll((els) => els.map((e) => e.classList.contains('sd')))).toEqual([true, false, false]);
    const box = (await me.nth(0).boundingBox())!, up = (await me.nth(1).boundingBox())!;
    expect(box.width).toBeGreaterThan(box.height); // 横着
    expect(up.height).toBeGreaterThan(up.width);
    await expect(page.locator('.me .meld:not(.chi):not(.agang) .t.took')).toHaveCount(0);
    const ag = page.locator('.me .meld.agang .t');
    expect(await ag.evaluateAll((els) => els.map((e) => (e.classList.contains('bk') ? 'b' : 'f')))).toEqual(['b', 'b', 'f', 'b']);
    // 上家（侧家牌本来横着）：吃进来那张竖起来；暗杠别人看不到，四张背面
    const L = page.locator('.opp-left .meld.chi .t');
    expect(await L.evaluateAll((els) => els.map((e) => e.classList.contains('sd')))).toEqual([false, true, true]);
    await expect(page.locator('.opp-left .meld.agang .t.bk')).toHaveCount(4);
    await expect(page.locator('.opp-left .meld.agang .t.up')).toHaveCount(0);
    await expect(page.locator('.opp-top .meld.chi .t.sd.took')).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('melds.png') });
    if (process.env.TURN_CUE_SHOTS) await page.screenshot({ path: `${process.env.TURN_CUE_SHOTS}/melds-${info.project.name}.png` });
  });

  test('每家刚打的那张：橙红点、够大，压在牌角；最新那张箭头和外圈同色', async ({ page }, info) => {
    await start(page);
    await push(page, { phase: 'play', turn: 'left', hand: HAND, discard: id(T(2), 3), rivers: { top: [id(27, 3), id(18, 3)], right: [id(13, 3)] } });
    const dot = page.locator('.opp-top ~ * .river .t.recent, .river .t.recent').first();
    await expect(dot).toBeVisible();
    const st = await dot.evaluate((e) => { const s = getComputedStyle(e, '::after'); return { bg: s.backgroundColor, w: parseFloat(s.width) }; });
    expect(st.bg).toBe('rgb(232, 78, 16)');
    expect(st.w).toBeGreaterThanOrEqual(10);
    const last = page.locator('.river .t.last');
    await expect(last).toHaveCount(1);
    expect(await last.evaluate((e) => getComputedStyle(e, '::after').borderTopColor)).toBe('rgb(232, 78, 16)');
    if (process.env.TURN_CUE_SHOTS) await page.screenshot({ path: `${process.env.TURN_CUE_SHOTS}/last-mark-${info.project.name}.png` });
  });
});

test('手机手牌大小：横吃、摸牌和满手都留在安全区，调档即时生效', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-landscape');
  await page.setViewportSize({ width: 956, height: 440 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 62, right: 62, top: 0, bottom: 20 } });
  await page.addInitScript(() => {
    if (!localStorage.getItem('mj-hand-size')) localStorage.setItem('mj-hand-size', 'invalid');
    localStorage.setItem('mj-skin', 'whale');
    localStorage.setItem('mj-rotate-themes', '0');
    localStorage.setItem('mj-tiles', 'porcelain');
    localStorage.setItem('mj-wildtip-off', '1');
    localStorage.removeItem('mj-hint-off');
  });
  await roomWithBots(page, 'en', 'mike');
  await waitMyTurn(page);
  const hand = HAND.slice(0, 14);
  const melds = [{ type: 'chi', tiles: [40, 44, 48], claimed: 40, from: 3 }];
  const draw = () => push(page, { phase: 'play', turn: 'me', hand, drawn: hand[13], melds });
  const measure = () => page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    return { left: box('.me > .plate').left, right: box('.me .hand').right,
      bottom: box('.me .hand').bottom, width: box('.me .hand .t').width };
  });
  await draw();
  await expect(page.locator('.me .meld .sd')).toHaveCount(1);
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect.poll(async () => (await measure()).bottom).toBeGreaterThanOrEqual(414);
  const normal = await measure();
  await page.locator('.callout').first().waitFor({ state: 'hidden' });
  await page.screenshot({ path: info.outputPath('normal.png'), scale: 'css' });

  expect(normal.width, JSON.stringify(normal)).toBeGreaterThanOrEqual(42);
  expect(normal.left).toBeLessThan(60);
  expect(normal.bottom).toBeGreaterThanOrEqual(414);
  expect(normal.bottom).toBeLessThanOrEqual(420);
  await page.locator('.top [data-act=settings]').tap();
  const size = (v: string) => page.locator(`[data-act=setHandSize][data-v="${v}"]`);
  await expect(size('normal')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: info.outputPath('settings.png'), scale: 'css' });
  await size('small').tap();
  expect((await measure()).width).toBeLessThan(normal.width);
  await size('large').tap();
  await expect(size('large')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.set-panel [data-act=closeOverlay]').tap();
  const large = await measure();
  expect(large.width).toBeGreaterThan(normal.width);
  expect(await page.evaluate(() => localStorage.getItem('mj-hand-size'))).toBe('large');
  await push(page, { phase: 'play', turn: 'top', hand: hand.slice(0, -1), melds });
  expect((await measure()).width).toBe(large.width);
  await draw();
  expect(await measure()).toEqual(large);
  await myTurn(page, [...HAND, 120], 120);
  const full = await measure();
  // 底排远离居中的灵动岛，给下方圆角留边。大档自动两排。
  for (const m of [normal, large, full]) {
    expect(m.left).toBeGreaterThanOrEqual(24);
    expect(m.right).toBeLessThanOrEqual(932);
  }
  const rows = () => page.locator('.hand .t').evaluateAll(els => new Set(els.map(e => (e as HTMLElement).offsetTop)).size);
  expect(await rows()).toBe(2);
  await page.screenshot({ path: info.outputPath('large.png'), scale: 'css' });
  await page.locator('.top [data-act=settings]').tap();
  const slider = page.getByRole('slider', {name:'Custom'});
  await slider.fill('99');
  expect(await rows()).toBe(1);
  await slider.fill('135');
  expect(await rows()).toBe(2);
  await expect(slider).toHaveValue('135');
  await page.locator('.set-panel [data-act=closeOverlay]').tap();

  // 13 张版没有花牌计数给聊天按钮垫位置。
  await page.evaluate(() => { (window as any).__last.game.flowerKind = -1; });
  await myTurn(page, hand, hand[13]);
  await expect(page.locator('.me > .fl')).toHaveCount(0);
  const first = page.locator('.me .hand .t').first();
  const chat = await page.locator('.me .chatb').boundingBox();
  expect(chat!.x + chat!.width).toBeLessThanOrEqual((await first.boundingBox())!.x);
  await page.reload();
  await page.locator('.top [data-act=settings]').tap({ timeout: 5000 });
  await expect(slider).toHaveValue('135');
});

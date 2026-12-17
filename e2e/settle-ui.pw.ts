// 老大 12-12：结算页重做。打完一局真牌后，从真实 WebSocket 推 RULES 例 1、例 2 的结算（用真引擎算出来的），
// 看：胡家的牌分组摆、关键张有标记、番名点了跳到规则锚点、每家明细、每笔钱的式子，以及各视口「下一局」都在第一屏。
// 截图存到 ~/reports/mahjong-settle-ui-20261212/（无头出图，不回灌对话）
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { DEFAULT_RULES as R } from '../src/engine/config';
import { scoreLoser, scoreWinner, type LoserInput, type WinInput } from '../src/engine/score';
import { settle } from '../src/engine/settle';
import { parseKinds, EAST, SOUTH, WEST, NORTH, WHITE } from '../src/engine/tiles';
import { cjkLeft, doubleTap, roomWithBots, waitMyTurn } from './helpers';

const SHOTS = homedir() + '/reports/mahjong-settle-ui-20261212';
mkdirSync(SHOTS, { recursive: true });
const k = (s: string) => parseKinds(s);
const K = (s: string) => k(s)[0];

const VPS: [string, number, number][] = [
  ['phone-landscape-740x360', 740, 360], ['phone-portrait-390x844', 390, 844],
  ['ipad-landscape-1180x820', 1180, 820], ['ipad-portrait-820x1180', 820, 1180],
  ['ipad-pro-landscape-1366x1024', 1366, 1024], ['ipad-pro-portrait-1024x1366', 1024, 1366],
  ['laptop13-1280x577', 1280, 577],
  // iPad Safari 横屏真实网页区（去掉地址栏、标签栏）：老大 12-13 看的就是这个尺寸
  ['ipad-pro-safari-1366x860', 1366, 860], ['ipad-air-safari-1180x700', 1180, 700],
];

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === 'phone-portrait', '竖屏在 phone-landscape（触屏）和 desktop 两个项目里逐个视口切过去测');
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    const w = window as any;
    const Orig = WebSocket;
    class Wx extends Orig {
      constructor(u: string | URL, p?: string | string[]) {
        super(u, p);
        w.__ws = this;
        this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state') w.__last = m; } catch { /* ping */ } });
      }
    }
    (window as any).WebSocket = Wx;
  });
});

async function toSettle(page: Page, lang: 'zh' | 'en') {
  await roomWithBots(page, lang);
  for (;;) {
    const mine = await waitMyTurn(page, true, 180_000);
    if (!mine) break;
    await doubleTap(page, '.hand .t.can >> nth=-1');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet .pay')).toBeVisible();
}

interface Seat { wind: number; win?: Omit<WinInput, 'seatWind'> & { melds: { type: any; kind: number }[] }; lose?: Omit<LoserInput, 'seatWind'> }
/** 用真引擎算一份结算：winnerWind 是胡家的风（东=庄家）；me 坐 meWind */
function craft(me: number, meWind: number, winnerWind: number, how: 'zimo' | 'discard', fromWind: number | null, de: number, seats: Seat[], rengDan = 0) {
  // 风是牌的 kind（EAST=27…），座位差按 w − EAST 算
  const dealer = (me - (meWind - EAST) + 4) % 4;
  const seatOf = (w: number) => (dealer + w - EAST) % 4;
  const used = new Map<number, number>();
  const id = (kd: number) => { const c = used.get(kd) ?? 0; used.set(kd, c + 1); return kd * 4 + c; };
  const players: any[] = [];
  let winTile = -1;
  for (const s of seats) {
    const seat = seatOf(s.wind);
    const melds = (s.win?.melds ?? s.lose?.melds ?? []).map((m) => ({ ...m, tiles: [id(m.kind), id(m.kind), id(m.kind)], from: seatOf(EAST + (s.wind - EAST + 1) % 4) }));
    const flowers = Array.from({ length: (s.win ?? s.lose)!.flowers }, () => id(WHITE));
    if (s.win) {
      const sc = scoreWinner({ ...s.win, seatWind: s.wind }, R);
      const [wg, ws] = sc.winAt!;
      const wt = s.win.winTile;
      winTile = id(wt === 'wild' ? de : (wt as number));
      const groups = sc.groups!.map((g, gi) => ({
        kind: g.t === 'chow' ? 'chi' : g.t,
        tiles: g.slots.map((kd, si) => (gi === wg && si === ws ? winTile : g.wild[si] ? id(de) : id(kd))),
        wild: g.slots.flatMap((kd, si) => (g.wild[si] ? [{ idx: si, as: kd }] : [])),
      }));
      const { groups: _g, winAt: _w, ...score } = sc;
      players[seat] = { score, hand: groups.flatMap((g) => g.tiles), melds, flowers, groups };
    } else {
      const score = scoreLoser({ ...s.lose!, seatWind: s.wind }, R);
      players[seat] = { score, hand: [], melds, flowers };
    }
  }
  const points = players.map((p) => p.score.points);
  const winner = seatOf(winnerWind);
  const st = settle(points, winner, dealer, R);
  if (rengDan) for (const x of st.transfers as any[]) if (x.kind === 'win') { x.money += rengDan; x.rengDan = rengDan; st.money[x.from] -= rengDan; st.money[winner] += rengDan; }
  return {
    dealer, de,
    result: { type: 'win', winner, how, from: fromWind === null ? null : seatOf(fromWind), winTile, players, transfers: st.transfers, money: st.money, nextDealer: dealer },
  };
}

/** RULES 例 2：南家点炮胡 110（RULES v2：混一色 1 番 + 南风刻 1 番 = 2 番，26 胡 × 4 = 104 → 110），庄家东点炮；我坐南 */
const ex2 = (me: number) => craft(me, SOUTH, SOUTH, 'discard', EAST, K('5m'), [
  { wind: SOUTH, win: { deKind: K('5m'), flowerKind: WHITE, melds: [{ type: 'peng', kind: K('2z') }, { type: 'peng', kind: K('7s') }], flowers: 0, handKinds: k('111s 24s 567s 99s'), wilds: 1, winTile: K('9s'), selfDraw: false, robKong: false, kongBloom: false, lastTile: false } },
  { wind: EAST, lose: { melds: [{ type: 'peng', kind: K('9p') }], flowers: 0, handKinds: k('1357m 2468s 1357p 4z') } },
  { wind: WEST, lose: { melds: [], flowers: 0, handKinds: k('333z 1357m 2468s 135p') } },
  { wind: NORTH, lose: { melds: [], flowers: 0, handKinds: k('13579m 2468s 13579p 12z') } },
]);
/** RULES 例 1：庄家东自摸 130（红中、白板 1 张），我坐南；rengDan 不为 0 时付胡家每笔另加扔弹 */
const ex1 = (me: number, rengDan = 0) => craft(me, SOUTH, EAST, 'zimo', null, K('7m'), [
  { wind: EAST, win: { deKind: K('7m'), flowerKind: WHITE, melds: [{ type: 'peng', kind: K('5z') }, { type: 'peng', kind: K('3s') }], flowers: 1, handKinds: k('999m 456p 24s 88p'), wilds: 1, winTile: K('5p'), selfDraw: true, robKong: false, kongBloom: false, lastTile: false } },
  { wind: SOUTH, lose: { melds: [{ type: 'peng', kind: K('1z') }], flowers: 0, handKinds: k('555p 1357m 269s 13p 4z') } },
  { wind: WEST, lose: { melds: [{ type: 'peng', kind: K('6z') }, { type: 'agang', kind: K('2m') }], flowers: 0, handKinds: k('13579m 2468s 1p') } },
  { wind: NORTH, lose: { melds: [], flowers: 0, handKinds: k('13579m 2468s 13579p 12z') } },
], rengDan);

async function push(page: Page, make: (me: number) => ReturnType<typeof craft>) {
  const me = await page.evaluate(() => (window as any).__last.me);
  const c = make(me);
  await page.evaluate((c) => {
    const w = window as any;
    const m = structuredClone(w.__last);
    m.game.dealer = c.dealer; m.dealer = c.dealer;
    m.game.deKind = c.de; m.game.deTile = c.de * 4 + 3;
    m.game.result = c.result;
    m.handNo = (m.handNo ?? 0) + 100; // 当成新的一局：展开状态清空
    delete m.played; delete m.playedMe;
    w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) }));
  }, c);
  await expect(page.locator('.sheet.settle')).toBeVisible();
  return c;
}

async function fitViewport(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(250);
  const keep = page.locator('[data-act="keepPortrait"]');
  if (await keep.isVisible().catch(() => false)) await keep.click();
  await expect(page.locator('.sheet.settle')).toBeVisible();
}

/** 「下一局」整个在视口里、没被别的东西盖住；结算框没有横向溢出 */
async function nextOnFirstScreen(page: Page) {
  return page.evaluate(() => {
    const b = document.querySelector<HTMLElement>('.sheet.settle [data-act="next"]');
    if (!b) return { ok: false, why: 'no button' };
    const r = b.getBoundingClientRect();
    const inView = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.height > 30;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const body = document.querySelector<HTMLElement>('.st-body')!;
    const sheet = document.querySelector<HTMLElement>('.sheet.settle')!.getBoundingClientRect();
    return {
      ok: inView && !!hit && b.contains(hit), why: JSON.stringify({ r, ih: innerHeight, iw: innerWidth, hit: hit?.className }),
      hOverflow: body.scrollWidth - body.clientWidth,
      wideEls: (() => { const br = body.getBoundingClientRect().right; return [...body.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > br + 1).slice(-3).map((e) => `${e.tagName}.${e.className} "${(e.textContent ?? '').slice(0, 30)}"`); })(),
      sheetFits: sheet.bottom <= innerHeight + 0.5 && sheet.right <= innerWidth + 0.5,
      // 明细里的几块（牌、算分、每家、付款）互不重叠
      overlaps: (() => {
        const rs = [...document.querySelectorAll('.st-grid > *')].map((e) => ({ c: e.className, r: e.getBoundingClientRect() })).filter((x) => x.r.height > 0);
        const bad: string[] = [];
        for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
          const a = rs[i].r, c = rs[j].r;
          if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) bad.push(`${rs[i].c} × ${rs[j].c}`);
        }
        return bad;
      })(),
    };
  });
}

for (const lang of ['zh', 'en'] as const) {
  test(`结算页：分组摆、关键张、明细、式子、跳规则、各视口下一局在第一屏（${lang}）`, async ({ page }, info) => {
    const touch = info.project.name !== 'desktop';
    const tag = touch ? 'touch-' : '';
    await toSettle(page, lang);
    await fitViewport(page, 1280, 800);
    await push(page, ex2);
    const zh = lang === 'zh';

    await expect(page.locator('.sheet.settle [data-act="next"]')).toHaveText(zh ? '下一局' : 'Next round');
    if (!zh) {
      await expect(page.locator('.sheet.settle .who').first()).toContainText('discarded the winning tile');
      await expect(page.locator('.st-xfer h3')).toHaveText('Who paid whom');
    }
    // 1. 胡家的牌：亮出的组 → 顺子刻子 → 将；组和组之间留空隙；得在它顶替的位置标「当 三条」
    const hand = page.locator('.st-grid > .sh-hand.grouped');
    const labels = await hand.locator('.grp.lab .gl').allInnerTexts();
    const [P, Pg, C, Pr] = zh ? ['碰', '刻子', '顺子', '将'] : ['Pung', 'Pung', 'Chow', 'Pair'];
    expect(labels.slice(0, 2)).toEqual([P, P]);
    expect(labels.slice(2, 5).sort()).toEqual([Pg, C, C].sort());
    expect(labels[5]).toBe(Pr);
    const gaps = await hand.evaluate((el) => {
      const rs = [...el.querySelectorAll('.grp.lab')].map((x) => x.getBoundingClientRect());
      return rs.slice(1).map((r, i) => (Math.abs(r.top - rs[i].top) < 4 ? r.left - rs[i].right : 99));
    });
    for (const gp of gaps) expect(gp).toBeGreaterThanOrEqual(10);
    await expect(hand.locator('.as')).toHaveText([zh ? '当 三条' : 'as 3B']);
    // 关键张：点炮的九条在将里，金框、上移、角上「胡」
    const win = hand.locator('.t.win');
    await expect(win).toHaveCount(1);
    await expect(win.locator('.hu-mark')).toHaveText(zh ? '胡' : 'Win');
    const lift = await win.evaluate((el) => {
      const sib = [...el.parentElement!.querySelectorAll('.t')].find((x) => x !== el)!;
      return sib.getBoundingClientRect().top - el.getBoundingClientRect().top;
    });
    expect(lift).toBeGreaterThanOrEqual(4);

    // 1b. 牌点一列：没胡的人里只有西家手里有暗刻（333z），只有他那一格标「含暗刻」；胡家不标
    const cp = page.locator('table.pay .cpung');
    await expect(cp).toHaveCount(1);
    await expect(cp).toHaveText(zh ? '含暗刻' : 'Concealed pung');
    if (zh) await expect(page.locator('tr.st-row:has(.cpung) .st-nm')).toContainText('西');

    // 2. 胡家明细：番名能点
    const fan = page.locator('.sh-calc .kvr.go[data-v="fan-mixed"]');
    await expect(fan).toContainText(zh ? '混一色' : 'Half flush');
    await expect(page.locator('.st-grid > .sh-calc .fx')).toContainText(zh ? '26 胡 × 22 = 104 → 110' : '26 Hu × 22 = 104 → 110');

    // 3. 每一笔的式子（和引擎算出来的一样）
    const pairs = async () => {
      const a = await page.locator('.xfer .math').allInnerTexts(), b = await page.locator('.xfer b').allInnerTexts();
      return a.map((x, i) => `${x} | ${b[i]}`);
    };
    const withMoney = (xs: string[], ms: string[]) => xs.map((x, i) => `${x} | ${ms[i]}`).sort();
    const got = await pairs();
    // 先付胡家、后互算
    expect(got.slice(0, 3).every((x) => x.includes(zh ? '胡家' : 'Winner'))).toBe(true);
    expect(got.slice().sort()).toEqual(withMoney(zh ? [
      '胡家牌点 110 ÷ 10 = 11',
      '胡家牌点 110 ÷ 20（两家都是闲家）= 5.5 → 6',
      '胡家牌点 110 ÷ 20（两家都是闲家）= 5.5 → 6',
      '西 20 − 东 10 = 10，÷ 10（有庄家）= 1',
      '东 10 − 北 0 = 10，÷ 10（有庄家）= 1',
      '西 20 − 北 0 = 20，÷ 20（两家都是闲家）= 1',
    ] : [
      "Winner's points 110 ÷ 10 = 11",
      "Winner's points 110 ÷ 20 (both non-dealers) = 5.5 → 6",
      "Winner's points 110 ÷ 20 (both non-dealers) = 5.5 → 6",
      '(20 − 10) ÷ 10 = 1 (dealer rate)',
      '(10 − 0) ÷ 10 = 1 (dealer rate)',
      '(20 − 0) ÷ 20 = 1 (both non-dealers)',
    ], ['11', '6', '6', '1', '1', '1']));

    // 4. 每家明细：窄屏点名字展开，宽屏直接全开
    await fitViewport(page, 740, 360);
    await expect(page.locator('.pay tr.dt')).toHaveCount(0);
    const westRow = page.locator('.pay tr.st-row').filter({ hasText: zh ? '西 ·' : 'West' });
    await westRow.locator('.st-tog').click();
    const det = page.locator('.pay tr.dt');
    await expect(det).toHaveCount(1);
    await expect(det).toContainText(zh ? '暗刻 西风（门风）' : 'Concealed pung · West (seat wind)');
    await expect(det.locator('.fx')).toHaveText(zh ? '8 胡 × 21 = 16 → 20' : '8 Hu × 21 = 16 → 20');
    await expect(westRow.locator('.st-tog')).toHaveAttribute('aria-expanded', 'true');
    const north = page.locator('.pay tr.st-row').filter({ hasText: zh ? '北 ·' : 'North' });
    await north.locator('.st-tog').click();
    await expect(page.locator('.pay tr.dt').nth(1)).toContainText(zh ? '没有刻、杠、将、花 → 0' : 'No pungs, kongs, pairs or flowers → 0');
    // 重画（有人点准备之类的状态更新）展开状态和滚动位置不丢
    await page.locator('.st-body').evaluate((el) => { el.scrollTop = 120; });
    await page.evaluate(() => { const w = window as any; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ ...w.__last, game: { ...w.__last.game } }) })); });
    await page.waitForTimeout(100);
    await expect(page.locator('.pay tr.dt')).toHaveCount(2);
    expect(await page.locator('.st-body').evaluate((el) => el.scrollTop)).toBe(120);
    await fitViewport(page, 1366, 1024);
    await expect(page.locator('.pay tr.dt')).toHaveCount(3);
    await expect(page.locator('.pay .st-tog[data-act]')).toHaveCount(0);

    // 5. 点番名：打开规则、跳到混一色那一条、高亮；大白话写着字牌和清一色；Esc 关掉回到结算页
    await fitViewport(page, 740, 360);
    await page.locator('.sh-calc .kvr.go[data-v="fan-mixed"]').click();
    const row = page.locator('#rule-fan-mixed');
    await expect(row).toBeVisible();
    await expect(row).toHaveClass(/lit/);
    await expect(row).toContainText(zh ? '整手牌只有一种花色（万、条、筒里的一种），再加上东南西北中发这类字牌，1 番；完全没有字牌就是清一色，3 番' : 'full flush, 3 Fan');
    const inSheet = await row.evaluate((el) => {
      const s = el.closest('.sheet')!.getBoundingClientRect(), r = el.getBoundingClientRect();
      return r.top >= s.top && r.bottom <= s.bottom;
    });
    expect(inSheet).toBe(true);
    await page.screenshot({ path: `${SHOTS}/${tag}${lang}-rules-jump-740x360.png` });
    await page.keyboard.press('Escape');
    await expect(page.locator('.sheet.settle')).toBeVisible();
    // 未胡家的番也能点：西家的「暗刻 西风（门风）」番 → 门风刻
    await expect(page.locator('.pay tr.dt')).toHaveCount(2);
    await page.locator('.pay tr.dt .kvr.go[data-v="fan-seatwind"]').first().click();
    await expect(page.locator('#rule-fan-seatwind')).toHaveClass(/lit/);
    await page.keyboard.press('Escape');

    // 6. 各视口：下一局在第一屏、不被盖住；结算框不出屏、不横向溢出；截图
    const bad: string[] = [];
    for (const [name, w, h] of VPS) {
      await fitViewport(page, w, h);
      const r = await nextOnFirstScreen(page);
      if (!r.ok) bad.push(`${name}: 下一局不在第一屏 ${r.why}`);
      if (!r.sheetFits) bad.push(`${name}: 结算框出屏`);
      if ((r.hOverflow ?? 0) > 1) bad.push(`${name}: 横向溢出 ${r.hOverflow}px ${r.wideEls?.join(' / ')}`);
      if (r.overlaps?.length) bad.push(`${name}: 重叠 ${r.overlaps.join(', ')}`);
      await page.screenshot({ path: `${SHOTS}/${tag}${lang}-ex2-${name}.png` });
    }
    expect(bad).toEqual([]);
    if (!zh) expect(await cjkLeft(page)).toEqual([]);

    // 7. 例 1 + 扔弹 15（连庄会话合进来后的样子）：庄家自摸、花单成一组、付胡家的式子加扔弹
    await fitViewport(page, 1280, 577);
    await push(page, (me) => ex1(me, 15));
    await expect(page.locator('.st-grid > .sh-hand .grp.lab .gl').last()).toHaveText(zh ? '花 ×1' : 'Flowers ×1');
    await expect(page.locator('.st-grid > .sh-hand .t.win .hu-mark')).toHaveCount(1);
    const m1 = await pairs();
    expect(m1.slice(0, 3)).toEqual(Array(3).fill(zh ? '胡家牌点 130 ÷ 10 = 13，+ 扔弹 15 = 28 | 28' : "Winner's points 130 ÷ 10 = 13, + streak bonus 15 = 28 | 28"));
    expect(m1.slice(3).sort()).toEqual(withMoney(zh
      ? ['西 40 − 南 10 = 30，÷ 20（两家都是闲家）= 1.5 → 2', '西 40 − 北 0 = 40，÷ 20（两家都是闲家）= 2', '南 10 − 北 0 = 10，÷ 20（两家都是闲家）= 0.5 → 1']
      : ['(40 − 10) ÷ 20 = 1.5 → 2 (both non-dealers)', '(40 − 0) ÷ 20 = 2 (both non-dealers)', '(10 − 0) ÷ 20 = 0.5 → 1 (both non-dealers)'], ['2', '2', '1']));
    for (const [name, w, h] of VPS) {
      await fitViewport(page, w, h);
      const r = await nextOnFirstScreen(page);
      expect(r.ok, `${name}: ${r.why}`).toBe(true);
      expect(r.overlaps, name).toEqual([]);
      if (['phone-landscape-740x360', 'phone-portrait-390x844', 'laptop13-1280x577', 'ipad-pro-landscape-1366x1024'].includes(name)) await page.screenshot({ path: `${SHOTS}/${tag}${lang}-ex1-${name}.png` });
    }
    // 中文界面：明细里看得到的「得」都带「（赖子）」
    if (zh) {
      const bare = await page.locator('.sheet.settle').evaluate((el) => (el.textContent ?? '').match(/得(?!（赖子）)/g)?.length ?? 0);
      expect(bare).toBe(0);
    }
    // 点下一局照常能点：自己的「已准备」或者（电脑都准备好了）直接开下一局
    await page.locator('.sheet.settle [data-act="next"]').click();
    await expect(page.locator('.sheet.settle [data-act="next"]')).toHaveCount(0);
  });
}

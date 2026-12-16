import { expect, test, type Page } from '@playwright/test';
import { Room } from '../src/server/room';
import { buildGame, fakeIO } from '../test/helpers';
import { installFreeze } from './freeze';
import { roomWithBots } from './helpers';

async function start(page: Page, lang: 'en' | 'zh' = 'zh') {
  await installFreeze(page);
  await page.addInitScript(() => localStorage.setItem('mj-wildtip-off', '1'));
  await roomWithBots(page, lang);
  await page.evaluate(() => {
    const w = window as any;
    w.__hold = true;
    w.__actions = [];
    w.__ws.send = (raw: string) => {
      if (raw.startsWith('{') && JSON.parse(raw).t === 'act') w.__actions.push(JSON.parse(raw).a.type);
    };
    w.__push = (v: any) => {
      w.__fake = true;
      w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(v) }));
      w.__fake = false;
    };
  });
}

async function win(page: Page, phase: string, seq: number, mode = '') {
  return page.evaluate(({ phase, seq, mode }) => {
    const w = window as any, v = structuredClone(w.__last), g = v.game;
    v.seats[v.me].auto = mode === 'auto';
    g.seq = seq;
    g.phase = phase;
    g.turn = phase === 'play' && mode !== 'other' ? v.me : (v.me + 3) % 4;
    g.legal = { hu: phase === 'play', discard: [], gangs: [], responded: mode === 'answered',
      claim: phase === 'play' ? null : { hu: mode !== 'peng', chi: [], peng: mode === 'peng', gang: false } };
    if (phase !== 'play') g[phase === 'claim' ? 'discard' : 'rob'] = { seat: g.turn, tile: 32 };
    w.__push(v);
    if (mode === 'stale') {
      g.legal.hu = false;
      w.__push(v);
    }
  }, { phase, seq, mode });
}
const actions = (page: Page) => page.evaluate(() => (window as any).__actions);

// 老大 12-13：取消自动胡。能胡时弹出醒目的「胡」，不点就不胡；老玩家本地存的 mj-auto-hu=1 也不生效。主动托管遇到可胡的牌，服务器先交还操作。
async function huBox(page: Page) {
  const hu = page.locator('.actions [data-act=hu]');
  await expect(hu).toBeVisible();
  return hu.evaluate((e) => {
    const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { h: r.height, w: r.width, inView: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
      onTop: !!top && (top === e || e.contains(top)), primary: e.classList.contains('primary') };
  });
}

test('能胡时弹出胡按钮，不点就不胡：自摸、接炮、抢杠都一样；点了才发；老玩家存的自动胡开关不生效', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-auto-hu', '1'));
  await start(page);
  expect(await page.evaluate(() => localStorage.getItem('mj-auto-hu'))).toBeNull();
  await win(page, 'play', 1, 'auto');
  await expect(page.locator('.actions [data-act=hu]')).toHaveCount(0); // 仍在托管中的旧状态不显示胡按钮
  for (const [i, phase] of ['play', 'claim', 'robkong'].entries()) {
    await win(page, phase, i + 6);
    await win(page, phase, i + 6); // 同一份广播收两次
    const b = await huBox(page);
    expect(b, phase).toMatchObject({ inView: true, onTop: true, primary: true });
    expect(b.h, phase).toBeGreaterThanOrEqual(44);
    await page.waitForTimeout(1500);
    expect(await actions(page), `${phase} 不点不胡`).toEqual(Array(i).fill('hu'));
    await page.click('.actions [data-act=hu]');
    expect(await actions(page), `${phase} 点了才胡`).toEqual(Array(i + 1).fill('hu'));
  }
  // 设置里没有自动胡这一项了
  await page.click('.top [data-act=settings]');
  await expect(page.locator('.set-panel')).toBeVisible();
  await expect(page.locator('[data-act=autoHu]')).toHaveCount(0);
});

test('英文版大牌两行时，Win 必须本人点，重复推送不代点', async ({page}, info) => {
  test.skip(info.project.name !== 'phone-landscape');
  await page.addInitScript(() => localStorage.setItem('mj-hand-size', 'large'));
  await start(page, 'en');
  for (const [i, phase] of ['play', 'claim', 'robkong'].entries()) {
    await win(page, phase, 20 + i);
    await win(page, phase, 20 + i);
    expect(await huBox(page)).toMatchObject({inView: true, onTop: true});
    await page.waitForTimeout(700);
    expect(await actions(page)).toEqual(Array(i).fill('hu'));
    await page.getByRole('button', { name: 'Win', exact: true }).tap();
    expect(await actions(page)).toEqual(Array(i + 1).fill('hu'));
  }
});

test('胡按钮在 320、390 竖屏、横屏、桌面都醒目、在屏幕里、不被挡', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
  await start(page);
  let seq = 40;
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    for (const phase of ['play', 'claim', 'robkong']) {
      await win(page, phase, ++seq);
      const b = await huBox(page);
      expect(b, `${width}×${height} ${phase}`).toMatchObject({ inView: true, onTop: true, primary: true });
      expect(b.h, `${width}×${height} ${phase}`).toBeGreaterThanOrEqual(44);
      expect(b.w, `${width}×${height} ${phase}`).toBeGreaterThanOrEqual(44);
    }
  }
  expect(await actions(page)).toEqual([]);
});

test('对家三至五组副露，连续缩放时明牌、牌背与音量栏互不遮挡', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '独立覆盖多种宽高和方向');
  await start(page);
  for (const [width, height] of [[1366,820],[1180,820],[1120,850],[1024,768],[844,390],[667,375],[568,320],[390,844],[320,568]]) {
    await page.setViewportSize({width, height});
    await page.waitForTimeout(140);
    if (width === 1366 && process.env.MJ_SCREENSHOTS) await page.waitForTimeout(2000);
    for (const count of [3,4,5]) {
      const check = await page.evaluate(count => {
        const w = window as any, v = structuredClone(w.__last);
        const s = (v.me + 2) % 4, p = v.game.players[s];
        v.seats[s].name = 'Alexanderson';
        v.game.pub[s] = 16;
        p.melds = [
          {type:'chi',tiles:[0,4,8],claimed:4},
          {type:'peng',tiles:[16,17,18]},
          {type:'gang',tiles:[48,49,50,51]},
          {type:'peng',tiles:[64,65,66]},
          {type:'gang',tiles:[80,81,82,83]},
        ].slice(0,count);
        p.handCount = 16 - 3 * count;
        w.__push(v);
        const all = (sel: string) => [...document.querySelectorAll(sel)];
        const buttons = all('.top .icons button').map(b => b.getBoundingClientRect()).filter(r => r.width);
        const avoid = [...buttons, document.querySelector('.room')!.getBoundingClientRect()];
        const wrong = all('.opp-top .meld .t,.opp-top .backs .t,.opp-top .plate').filter(el => {
          const r = el.getBoundingClientRect();
          return r.left < 0 || r.right > innerWidth || r.width < 5 || avoid.some(b =>
            b.x < r.right && b.right > r.x && b.y < r.bottom && b.bottom > r.y);
        });
        return { tiles: all('.opp-top .meld .t').length, bad: wrong.length, blocked: buttons.filter(b =>
          b.right > innerWidth + .5 || !document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('.icons button')).length };
      }, count);
      expect(check, width + ' / ' + count).toEqual({tiles: [10,13,17][count-3],bad:0,blocked:0});
      if (count === 5 && process.env.MJ_SCREENSHOTS) await page.screenshot({path:process.env.MJ_SCREENSHOTS+'/rack-'+width+'.png'});
    }
  }
});

test('真实牌型能自摸：不点不胡，点了胡服务器按这条指令结算并显示题字', async ({page}, info) => {
  const missingStreak: string[] = [];
  page.on('response', r => {
    if (/\/streak-[^/]+\.mp3$/.test(r.url()) && r.status() === 404) missingStreak.push(r.url());
  });
  await start(page);
  const machineVoice = await page.evaluateHandle(() => {
    const lines: string[] = [];
    speechSynthesis.speak = u => { lines.push(u.text); };
    return lines;
  });
  const room = Room.create('62345', fakeIO(13).io);
  for (let i=0; i<4; i++) room.connect('p'+i, ['阿江','阿福','小玲','阿旺'][i]);
  room.handle('p0', {t:'start'});
  room.d.game = buildGame({de:'8p', hands:[
    '123456789m 123p 789s 11z',
    '123456789s 456789p 2z',
    '123456789p 123m 456s 3z',
    '123456789m 123s 456p 4z',
  ]});
  const push = (v: unknown) => page.evaluate(v => (window as any).__push(v),v);
  await push(room.view(0));
  await page.waitForTimeout(1000);
  expect(await actions(page)).toEqual([]); // 不自动胡
  await page.click('.actions [data-act=hu]');
  expect(await actions(page)).toEqual(['hu']);
  expect(room.handle('p0', {t:'act',a:{type:'hu'}})).toBeNull();
  expect(room.d.game.result).toMatchObject({winner:0,how:'zimo'});
  await push(room.view(0));
  await expect(page.locator('.set-panel')).toHaveCount(0);
  await expect(page.locator('.self-draw')).toHaveText('自摸');
  expect(missingStreak).toEqual([]);
  expect(await machineVoice.jsonValue()).not.toContainEqual(expect.stringContaining('连庄'));
  await page.locator('.zimo-art').evaluate((img: HTMLImageElement) => img.decode());
  await expect(page.locator('.settle .pay .st-row')).toHaveCount(4);
  await expect.poll(() => page.locator('.settle .sh-foot button').evaluateAll(buttons => {
    const sheet = document.querySelector('.settle')!.getBoundingClientRect();
    return buttons.every(b => {
      const r = b.getBoundingClientRect();
      return r.left >= sheet.left && r.right <= sheet.right && r.bottom <= innerHeight && r.height >= 43.9;
    });
  })).toBe(true);
  if (process.env.MJ_SCREENSHOTS) {
    await page.waitForTimeout(650);
    await page.screenshot({path:process.env.MJ_SCREENSHOTS+'/win-'+info.project.name+'.png'});
  }
  await push({t:'chat',seat:1,p:23});
  const chat = page.locator('.result-chat');
  await expect(chat).toBeVisible();
  await expect.poll(() => chat.evaluate(b => {
    const r = b.getBoundingClientRect();
    return [...document.querySelectorAll('.settle .sh-hand,.settle .sh-foot button,.settle .self-draw')].every(e => {
      const t = e.getBoundingClientRect();
      return r.right <= t.left || r.left >= t.right || r.bottom <= t.top || r.top >= t.bottom;
    });
  })).toBe(true);
});

test('局中关闭连接，两秒内用原来的房间和座位收到新状态', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop' || !!process.env.E2E_URL, '只在本地服务验证关闭握手');
  await installFreeze(page);
  await roomWithBots(page);
  await page.evaluate(() => {
    const w = window as any;
    w.beforeDrop = w.__mj.view;
    w.oldSocket = w.__ws;
    w.oldSocket.close(1000);
  });
  await page.waitForFunction(() => {
    const w = window as any, v = w.__mj.view;
    return w.__ws !== w.oldSocket && w.__mj.status === 'open' && v && v !== w.beforeDrop &&
      v.code === w.beforeDrop.code && v.handNo === w.beforeDrop.handNo && v.me === w.beforeDrop.me && v.seats[v.me].online;
  }, null, {timeout:2000});
});

test('三句电脑接话均显示，不请求不存在的录音或机器朗读', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop');
  // p22–p24 从 -33 起有真人录音（VOICED_COUNT = 25）：可以请求，但不能 404；也不能退回机器朗读
  const missing: string[] = [];
  page.on('response', res => { if (/\/p2[234]\.mp3/.test(res.url()) && !res.ok()) missing.push(`${res.status()} ${res.url()}`); });
  page.on('requestfailed', req => { if (/\/p2[234]\.mp3/.test(req.url())) missing.push(`failed ${req.url()}`); });
  await start(page);
  const spoken = await page.evaluate(() => {
    const w = window as any;
    const speech: string[] = [];
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { speech.push(u.text); };
    for (const seat of [1,2,3]) w.__push({t:'chat',seat,p:21+seat});
    return speech;
  });
  expect(spoken).toEqual([]);
  for (const line of ['茶还没凉呢，你又杠上了！','哎哟，这张你都摸得到！','先说好，今天谁赢谁请夜宵。']) await expect(page.locator('.bubble').filter({hasText:line})).toBeVisible();
  expect(missing).toEqual([]);
});

// 老大 12-13：结算页「关键一手 · 换一张打呢？」的页面片段（src/client/hand-review.ts）：
// 折叠入口、还原整手、点别的牌比较、回到实打；中英文各一遍；不进打牌事件委托的范围；没有关键一手/观战不显示。
import { beforeEach, describe, expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { DICT, setLang, tileName } = await import('../src/client/i18n');
const ui = await import('../src/client/hand-review');
const { parseKinds } = await import('../src/engine/tiles');

const WHITE = 33, DE = 8;
const P = (n: number) => 18 + n - 1;
const S = (n: number) => 9 + n - 1;
const ids = (s: string) => {
  const used = new Map<number, number>();
  return parseKinds(s).map((k) => { const i = used.get(k) ?? 0; used.set(k, i + 1); return k * 4 + i; });
};
const H16 = ids('123m 456m 789s 234p 2345s 9p');
const NINE_P = P(9) * 4;

function turn(o: { discards?: number[][]; melds?: any[][]; flowers?: number[]; seq?: number } = {}): any {
  const me = 0, hand = H16.slice();
  return {
    t: 'state', code: '61234', gid: 'g1', handNo: 1, me, stage: 'playing',
    seats: [0, 1, 2, 3].map((i) => ({ bot: i !== me, auto: false, online: true, name: 'P' + i })),
    game: {
      seq: o.seq ?? 10, phase: 'play', turn: me, deKind: DE, deTile: DE * 4 + 3, flowerKind: WHITE, wilds: true, drawn: hand.at(-1),
      players: [0, 1, 2, 3].map((s) => ({ handCount: s === me ? hand.length : 16, hand: s === me ? hand : null, melds: o.melds?.[s] ?? [], flowers: s === me ? o.flowers ?? [] : [], discards: o.discards?.[s] ?? [] })),
      legal: { discard: hand.slice(), hu: false, gangs: [], claim: null, responded: false },
      evs: [{ type: 'discard', seat: 3, tile: 200, n: 7 }],
    },
  };
}
function settled(v: any, tile: number): any {
  const w = structuredClone(v);
  const g = w.game, p = g.players[0];
  p.hand = p.hand.filter((x: number) => x !== tile); p.discards.push(tile);
  g.evs = [...g.evs, { type: 'discard', seat: 0, tile, n: 8 }]; g.seq += 1; g.turn = 1; g.legal = null; g.drawn = -1;
  return w;
}
const result = (v: any): any => {
  const w = structuredClone(v);
  w.stage = 'result'; w.game.phase = 'over'; w.game.result = { type: 'draw', winner: null };
  w.played = [0, 1, 2, 3].map((s) => ({ name: 'P' + s, bot: s !== 0, moved: false, currentSeat: s }));
  w.playedMe = 0;
  return w;
};

const T = (id: number) => `<span class="t" data-id="${id}"><img alt="${tileName(id >> 2)}"></span>`;
const ctx = { T, sortTiles: (a: number[]) => a.slice().sort((x, y) => x - y), svg: () => '<svg></svg>' };
const CJK = /[㐀-鿿豈-﫿　-〿！-｠]/;

/** 真实流程：收到一帧，点出 9p，服务器确认，进结算 */
function played(river: number[][] = [[], [], [], [13 * 4 + 3]]) {
  const v = turn({ discards: river });
  ui.reviewState(v, false);
  ui.reviewSend(v, false, NINE_P);
  const done = settled(v, NINE_P);
  ui.reviewState(done, false);
  return result(done);
}

beforeEach(() => { ui.reviewReset(); setLang('zh'); });

describe('关键一手页面：折叠入口', () => {
  it('收起时只有一行入口，文案是「关键一手 · 换一张打呢？」，不带别的内容', () => {
    const r = played();
    const html = ui.reviewSection(r, false, ctx);
    expect(html).toContain('关键一手 · 换一张打呢？');
    expect(html).toContain('data-act="hrToggle"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('hr-body');
    expect(html).not.toContain('aria-controls'); // 收起时没有可控制的元素
    expect(html).toContain('<span class="hr-ico" aria-hidden="true">'); // 实打那张牌图当引子
    expect(html).not.toContain('data-act="next"');
  });
  it('没有关键一手、观战、还没结算：什么都不出', () => {
    expect(ui.reviewSection(result(turn()), false, ctx)).toBe('');
    const r = played();
    expect(ui.reviewSection(r, true, ctx)).toBe('');
    expect(ui.reviewSection(settled(turn(), NINE_P), false, ctx)).toBe('');
  });
  it('换了一局：旧的展开状态不带过去', () => {
    const r = played();
    expect(ui.reviewSection(r, false, ctx)).not.toContain('hr-body'); // 先看到入口
    ui.reviewToggle();
    expect(ui.reviewSection(r, false, ctx)).toContain('hr-body');
    ui.reviewReset();
    const r2 = played();
    expect(ui.reviewSection(r2, false, ctx)).not.toContain('hr-body');
  });
});

describe('关键一手页面：展开后', () => {
  it('还原整手：17 张牌都在，能打的都是按钮，实打那张带「实打」标记；两行之内说清听口和未见', () => {
    const r = played();
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    const html = ui.reviewSection(r, false, ctx);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="hr-body"');
    expect(html).toContain('id="hr-body"');
    expect((html.match(/data-act="hrPick"/g) ?? []).length).toBe(17);
    expect(html).toMatch(new RegExp(`class="hr-t played[^"]*"[^>]*data-v="${P(9)}"`));
    expect((html.match(/class="hr-t played/g) ?? []).length).toBe(1); // 只有实打那一张带标记
    expect(html).toContain('<i class="hr-mark" aria-hidden="true">实打</i>');
    expect(html).toContain('打九筒听');
    expect(html).toMatch(/<em>×3<\/em>/);
    expect(html).toMatch(/<em>×2<\/em>/);
    expect(html).toContain('共未见 5 张'); // 两张听牌：给总数
    expect(html).toContain('点一张牌，看看换打后能听什么');
    expect(html).toContain('未见包括其他三家的手牌和牌墙。');
    expect(html).not.toContain('hrBack'); // 选的就是实打，不用回
  });
  it('点另一张牌：多出「换成」那一行和「回到实打」；再点回去恢复', () => {
    const r = played();
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    ui.reviewPick(S(2));
    let html = ui.reviewSection(r, false, ctx);
    expect(html).toContain('换成');
    expect(html).toContain('打二条听');
    expect(html).toContain('<small class="hr-un">未见</small>'); // 单听：数字旁写「未见」，不再重复总数
    expect(html).not.toContain('共未见 3 张');
    expect(html).toContain('data-act="hrBack"');
    expect(html.indexOf('hr-row alt')).toBeLessThan(html.indexOf('data-act="hrBack"')); // 返回在换选那一行里
    expect(html.indexOf('data-act="hrBack"')).toBeLessThan(html.indexOf('hr-note'));
    expect(html).toMatch(new RegExp(`data-act="hrPick" data-v="${S(2)}" aria-pressed="true"`));
    expect(html).toMatch(new RegExp(`data-v="${P(9)}" aria-pressed="false"`));
    ui.reviewBack();
    html = ui.reviewSection(r, false, ctx);
    expect(html).not.toContain('data-act="hrBack"');
    expect(html).not.toContain('换成');
  });
  it('点打了不听牌的牌：说「不听牌」，不列听口', () => {
    const r = played();
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    ui.reviewPick(S(3));
    const html = ui.reviewSection(r, false, ctx);
    expect(html).toContain('打三条后不听牌');
  });
  it('点到不存在的牌种不会改选中', () => {
    const r = played();
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    ui.reviewPick(99);
    expect(ui.reviewSection(r, false, ctx)).not.toContain('data-act="hrBack"');
  });
  it('花、亮出的组也还原（不是按钮）', () => {
    ui.reviewReset();
    const v = turn({ melds: [[{ type: 'peng', kind: 4, tiles: [16, 17, 18], from: 1, claimed: 18 }], [], [], []], flowers: [WHITE * 4] });
    ui.reviewState(v, false);
    ui.reviewSend(v, false, NINE_P);
    const done = settled(v, NINE_P);
    ui.reviewState(done, false);
    const r = result(done);
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    const html = ui.reviewSection(r, false, ctx);
    expect(html).toContain('碰');
    expect(html).toContain('花 ×1');
    expect((html.match(/data-act="hrPick"/g) ?? []).length).toBe(17); // 组和花不是按钮
  });
  it('不会被打牌的事件委托碰到：不在 .hand 里，只用 hr 自己的 data-act', () => {
    const r = played();
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    ui.reviewPick(S(2));
    const html = ui.reviewSection(r, false, ctx);
    expect(html).not.toMatch(/class="(?:[^"]* )?hand[ "]/);
    expect(html).not.toMatch(/class="(?:[^"]* )?(?:can|sel|going)[ "]/);
    const acts = new Set([...html.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]));
    expect([...acts].sort()).toEqual(['hrBack', 'hrPick', 'hrToggle']);
    expect(html).not.toMatch(/tabindex|role="button"/);
  });
});

describe('中英文', () => {
  it('英文版整段零中文，自然短句', () => {
    setLang('en');
    const r = played();
    ui.reviewSection(r, false, ctx);
    ui.reviewToggle();
    ui.reviewPick(S(2));
    const html = ui.reviewSection(r, false, ctx);
    expect(CJK.test(html.replace(/<img[^>]*>/g, ''))).toBe(false);
    expect(html).toContain('Key discard · What if?');
    expect(html).toContain('Tap a tile to try that discard.');
    expect(html).toContain('Unseen includes tiles in other hands and the wall.');
    expect(html).toContain('Back to played');
    expect(html).toContain('9D, 3 unseen');
  });
  it('每个 hr 文案中英都有，英文里没有汉字', () => {
    const keys = Object.keys(DICT.zh).filter((k) => k.startsWith('hr'));
    expect(keys.length).toBeGreaterThanOrEqual(12);
    for (const k of keys) {
      expect((DICT.en as any)[k], k).toBeTruthy();
      expect(CJK.test((DICT.en as any)[k]), k).toBe(false);
    }
  });
  it('「未见」不会写成牌墙余牌：中英文说明里都带「他人手牌」', () => {
    expect(DICT.zh.hrNote).toBe('未见包括其他三家的手牌和牌墙。');
    expect(DICT.en.hrNote).toBe('Unseen includes tiles in other hands and the wall.');
    expect(DICT.zh.hrLead).toBe('点一张牌，看看换打后能听什么');
    expect(DICT.en.hrLead).toBe('Tap a tile to try that discard.');
    for (const k of ['hrNote', 'hrLead', 'hrTitle'] as const) {
      expect(DICT.zh[k]).not.toMatch(/必胜|一定|最优|失误|应该打/);
      expect(DICT.en[k]).not.toMatch(/mistake|best|should have|promise/i);
    }
  });
});

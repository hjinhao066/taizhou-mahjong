// 斗地主牌型判定和比较：每种牌型至少一正一反（DDZ.md 1.3、2.3）
import { describe, expect, it } from 'vitest';
import { parseRanks, pickIds, rankOf } from '../src/games/ddz/cards';
import { mulberry32 } from '../src/engine/tiles';
import { decideView } from '../src/games/ddz/bot';
import { beats, bombMult, followPlays, parseCounts, pickCombo, playAs, type Combo } from '../src/games/ddz/combo';
import { countsOf2 } from '../src/games/ddz/combo';
import { CLASSIC, FOUR, rulesFor, type DdzRules } from '../src/games/ddz/rules';
import { act, currentMult, newGame } from '../src/games/ddz/game';

const P = (s: string, R: DdzRules = CLASSIC): Combo | null => {
  const r = parseRanks(s);
  const all = parseCounts(countsOf2(r), r.length, R);
  return all.length ? all.sort((a, b) => b.power - a.power || b.len - a.len)[0] : null;
};
const T = (s: string, R: DdzRules = CLASSIC) => P(s, R)?.type ?? null;
const types = (s: string, R: DdzRules = CLASSIC) => { const r = parseRanks(s); return parseCounts(countsOf2(r), r.length, R).map((c) => c.type).sort(); };
/** a 压不压得住 b（a、b 都按点数串） */
const B = (a: string, b: string, R: DdzRules = CLASSIC) => {
  const pa = parseRanks(a), pb = parseRanks(b);
  const prev = parseCounts(countsOf2(pb), pb.length, R)[0];
  return parseCounts(countsOf2(pa), pa.length, R).some((c) => beats(c, prev));
};

describe('经典牌型判定', () => {
  it('单张', () => { expect(T('3')).toBe('single'); expect(T('D')).toBe('single'); });
  it('对子', () => { expect(T('33')).toBe('pair'); expect(T('22')).toBe('pair'); expect(T('34')).toBeNull(); });
  it('大小王是王炸不是对子', () => { expect(T('XD')).toBe('rocket'); expect(types('XD')).toEqual(['rocket']); });
  it('三张', () => { expect(T('555')).toBe('trio'); expect(T('556')).toBeNull(); });
  it('三带一', () => { expect(T('5556')).toBe('trio1'); expect(T('555D')).toBe('trio1'); expect(T('5566')).toBeNull(); });
  it('四张同点是炸弹不是三带一', () => { expect(types('5555')).toEqual(['bomb']); });
  it('三带二（带一对）', () => { expect(T('55566')).toBe('trio2'); expect(T('55567')).toBeNull(); expect(T('555XD')).toBeNull(); });
  it('顺子 5 张起、最大到 A', () => {
    expect(T('34567')).toBe('straight');
    expect(T('TJQKA')).toBe('straight');
    expect(T('3456789TJQKA')).toBe('straight');
    expect(T('3456')).toBeNull();
    expect(T('JQKA2')).toBeNull();
    expect(T('A2345')).toBeNull();
    expect(T('34568')).toBeNull();
  });
  it('连对 3 对起', () => {
    expect(T('334455')).toBe('pairChain');
    expect(T('QQKKAA')).toBe('pairChain');
    expect(T('3344')).toBeNull();
    expect(T('KKAA22')).toBeNull();
    expect(T('334466')).toBeNull();
  });
  it('飞机不带', () => { expect(T('333444')).toBe('plane'); expect(T('333555')).toBeNull(); expect(T('KKKAAA')).toBe('plane'); expect(T('AAA222')).toBeNull(); });
  it('飞机带单', () => {
    expect(T('33344456')).toBe('plane1');
    expect(T('33344455')).toBe('plane1'); // 两张一样的当两张单牌
    expect(T('333444X5')).toBe('plane1'); // 单带一张王可以
    expect(T('3334445')).toBeNull();
    expect(T('333444XD')).toBeNull(); // 王炸不能拆开当翅膀
    expect(T('33344434')).toBeNull(); // 翅膀不能和机身同点
  });
  it('飞机带对', () => {
    expect(T('3334445566')).toBe('plane2');
    expect(T('3334445567')).toBeNull();
    expect(T('3334445555')).toBeNull(); // 炸弹不能拆成两对当翅膀
  });
  it('三连飞机带三单', () => { expect(T('333444555789')).toBe('plane1'); });
  it('333444555666 既是四连飞机也是三连带三单', () => { expect(types('333444555666')).toContain('plane'); expect(types('333444555666')).toContain('plane1'); });
  it('四带两单、四带两对', () => {
    expect(T('555567')).toBe('four2');
    expect(T('555566')).toBe('four2');
    expect(T('55556677')).toBe('four22');
    expect(T('5555XD')).toBeNull();
    expect(T('5555667')).toBeNull();
    expect(T('55556666')).toBeNull(); // 炸弹拆成两对不行
    expect(T('555566', { ...CLASSIC, fourTwoPair: false })).toBeNull(); // 开关：两张单牌不能是一对
  });
  it('乱牌不成型', () => { expect(T('3579')).toBeNull(); expect(T('33345')).toBeNull(); });
});

describe('经典比大小', () => {
  it('同牌型比主牌', () => {
    expect(B('4', '3')).toBe(true);
    expect(B('3', '4')).toBe(false);
    expect(B('2', 'A')).toBe(true);
    expect(B('X', '2')).toBe(true);
    expect(B('D', 'X')).toBe(true);
    expect(B('X', 'D')).toBe(false);
  });
  it('三带一比三张的点数，不看带的牌', () => { expect(B('6663', '5554')).toBe(true); expect(B('555A', '6663')).toBe(false); });
  it('顺子长度不同不能压', () => { expect(B('456789', '34567')).toBe(false); expect(B('45678', '34567')).toBe(true); });
  it('牌型不同不能压', () => { expect(B('666', '55')).toBe(false); expect(B('5556', '55566')).toBe(false); });
  it('炸弹压一切非炸弹', () => { expect(B('3333', '22')).toBe(true); expect(B('3333', '3456789TJQKA')).toBe(true); expect(B('22', '3333')).toBe(false); });
  it('大炸弹压小炸弹', () => { expect(B('4444', '3333')).toBe(true); expect(B('3333', '4444')).toBe(false); });
  it('王炸最大', () => { expect(B('XD', '2222')).toBe(true); expect(B('2222', 'XD')).toBe(false); });
  it('首出任何合法牌型，跟牌必须压过', () => {
    const ids = [0, 1, 2]; // 三张 3
    expect(playAs(ids, null, CLASSIC)?.type).toBe('trio');
    expect(playAs([0], { type: 'single', main: 4, len: 1, n: 1, power: 0 }, CLASSIC)).toBeNull();
  });
});

describe('四人两副牌', () => {
  const R = FOUR;
  it('4–8 张同点都是炸弹，张数多的大', () => {
    expect(T('55555', R)).toBe('bomb');
    expect(T('55555555', R)).toBe('bomb');
    expect(B('333333', '22222', R)).toBe(true);
    expect(B('22222', '333333', R)).toBe(false);
    expect(B('66666', '55555', R)).toBe(true);
  });
  it('飞机带对子不能拿两对王当翅膀（等于拆天王炸）', () => {
    expect(T('333444XXDD', R)).toBeNull();
    expect(T('333444XX55', R)).toBe('plane2');
  });
  it('只有四张王是王炸（天王炸），最大', () => {
    expect(T('XXDD', R)).toBe('rocket');
    expect(B('XXDD', '88888888', R)).toBe(true);
    expect(B('88888888', 'XXDD', R)).toBe(false);
  });
  it('两张小王、两张大王是普通对子；一大一小、三张王不成牌', () => {
    expect(T('XX', R)).toBe('pair');
    expect(T('DD', R)).toBe('pair');
    expect(B('DD', 'XX', R)).toBe(true);
    expect(B('XX', '22', R)).toBe(true);
    expect(T('XD', R)).toBeNull();
    expect(T('XXD', R)).toBeNull();
    expect(B('XX', '3333', R)).toBe(false);
  });
  it('四人：炸弹倍数 4、5 张不翻，6、7 张 ×2，8 张和天王炸 ×3', () => {
    const m = (s: string) => bombMult(P(s, R)!, R);
    expect([m('3333'), m('33333'), m('333333'), m('3333333'), m('33333333'), m('XXDD')]).toEqual([1, 1, 2, 2, 3, 3]);
    expect(bombMult(P('3333')!, CLASSIC)).toBe(2);
    expect(bombMult(P('XD')!, CLASSIC)).toBe(2);
  });
  it('三带一不能出，三带二可以', () => { expect(T('5556', R)).toBeNull(); expect(T('55566', R)).toBe('trio2'); });
  it('没有四带二', () => { expect(T('555567', R)).toBeNull(); });
  it('飞机只能带对', () => { expect(T('33344456', R)).toBeNull(); expect(T('3334445566', R)).toBe('plane2'); });
  it('顺子、连对照常', () => { expect(T('34567', R)).toBe('straight'); expect(T('334455', R)).toBe('pairChain'); });
});

describe('找能压的牌', () => {
  it('跟单张：从小到大，最后是炸弹', () => {
    const cnt = countsOf2(parseRanks('3 5 9 9 9 9 X D'));
    const ps = followPlays(cnt, { type: 'single', main: 4, len: 1, n: 1, power: 0 }, CLASSIC);
    expect(ps.map((p) => p.combo.type)).toEqual(['single', 'single', 'single', 'single', 'bomb', 'rocket']);
    expect(ps[0].ranks).toEqual([5]);
  });
  it('跟三带一：带最便宜的单张', () => {
    const cnt = countsOf2(parseRanks('3 77 888'));
    const ps = followPlays(cnt, { type: 'trio1', main: 6, len: 1, n: 4, power: 0 }, CLASSIC);
    expect(ps[0].ranks.sort()).toEqual([3, 8, 8, 8].sort());
  });
  it('跟顺子：同长度更大的', () => {
    const cnt = countsOf2(parseRanks('456789'));
    const ps = followPlays(cnt, { type: 'straight', main: 7, len: 5, n: 5, power: 0 }, CLASSIC);
    expect(ps.map((p) => p.combo.main)).toEqual([8, 9]);
  });
  it('压不住返回空', () => {
    const cnt = countsOf2(parseRanks('3 4 5'));
    expect(followPlays(cnt, { type: 'pair', main: 3, len: 1, n: 2, power: 0 }, CLASSIC)).toEqual([]);
  });
});

describe('电脑跟牌不拆炸弹', () => {
  const all = Array.from({ length: 54 }, (_, i) => i);
  const ids = (s: string, pool = all) => pickIds(parseRanks(s), pool)!;
  function view(hand: string, lead: string, leadCount: number) {
    const h = ids(hand);
    const rest = all.filter((x) => !h.includes(x));
    const cards = ids(lead, rest);
    return {
      rules: CLASSIC, seat: 1, hand: h, phase: 'play' as const, landlord: 0,
      counts: [leadCount, h.length, 17], played: cards,
      bottom: [], lead: { seat: 0, cards, combo: playAs(cards, null, CLASSIC)! },
      canPass: true, bidOptions: [], bestBid: 3,
    };
  }
  it('地主出对 3、农民有 4444 没别的对子：不拆炸弹跟对 4', () => {
    const a = decideView(view('4444 6 8 9 J Q K', '33', 15));
    expect(a.type === 'pass' || (a.type === 'play' && a.cards.length === 4)).toBe(true);
  });
  it('地主只剩 2 张时可以拆（急了）', () => {
    const a = decideView(view('4444 6 8 9 J Q K', '33', 2));
    expect(a.type).toBe('play');
  });
  it('有王炸时不拿小王跟单张', () => {
    const a = decideView(view('XD 6 8 9 J Q K', 'A', 15));
    expect(a.type === 'pass' || (a.type === 'play' && (!a.cards.some((x: number) => x >= 52) || a.cards.length === 2))).toBe(true);
  });
});

describe('判牌和找牌一致（GPT 审稿 P0）', () => {
  const C = (s: string, R: DdzRules = CLASSIC) => { const c = countsOf2(parseRanks(s)); return pickCombo(parseCounts(c, parseRanks(s).length, R))!; };
  const full = (hand: string, prev: string) => {
    const cnt = countsOf2(parseRanks(hand));
    return followPlays(cnt, C(prev), CLASSIC).filter((p) => p.ranks.length === parseRanks(hand).length);
  };
  it('555666+99 压 333444+78，一把出完', () => { expect(full('55566699', '33344478').length).toBeGreaterThan(0); });
  it('5555+33 压 4444+78，一把出完', () => { expect(full('555533', '444478').length).toBeGreaterThan(0); });
  it('三连飞机带三单 666777888+999 压 333444555+789', () => { expect(full('666777888999', '333444555789').length).toBeGreaterThan(0); });

  // 随机小手牌：枚举所有子集，有任何一手合法压得过，找牌就不能为空；整手压得过，找牌里就要有整手
  it('随机 3000 手：找牌不漏', () => {
    const rnd = mulberry32(2026);
    const prevs = ['3', '33', '333', '3334', '33344', '34567', '334455', '333444', '33344456', '3334445566', '333355', '33335566', '6', '99', 'TTT5'];
    for (let it = 0; it < 3000; it++) {
      const deck = Array.from({ length: 54 }, (_, i) => i);
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      const n = 4 + Math.floor(rnd() * 7);
      const hand = deck.slice(0, n).map(rankOf);
      const prev = C(prevs[it % prevs.length]);
      const cnt = countsOf2(hand);
      const found = followPlays(cnt, prev, CLASSIC);
      let any = false, whole = false;
      for (let mask = 1; mask < 1 << n && !(any && whole); mask++) {
        const sub = hand.filter((_, i) => mask & (1 << i));
        const ok = parseCounts(countsOf2(sub), sub.length, CLASSIC).some((c) => beats(c, prev));
        if (ok) { any = true; if (sub.length === n) whole = true; }
      }
      const ctx = `手牌 ${hand.join(',')} 上一手 ${prevs[it % prevs.length]}`;
      expect(found.length > 0, ctx).toBe(any);
      if (whole) expect(found.some((p) => p.ranks.length === n), ctx).toBe(true);
      // 找到的每一手都得真能压过、真在手里
      for (const p of found) {
        expect(beats(p.combo, prev), ctx).toBe(true);
        const pc = countsOf2(p.ranks);
        expect(pc.every((k, r) => k <= cnt[r]), ctx).toBe(true);
      }
    }
  });
});

describe('状态机细节（GPT 审稿）', () => {
  it('连着 3 次没人叫：前两次重发，第三次不重发，这一副的首叫当地主、1 分，事件是 forced', () => {
    const rnd = mulberry32(5);
    const g = newGame(CLASSIC, 0, rnd);
    const firsts: number[] = [];
    for (let i = 0; i < 20 && g.phase === 'bid'; i++) {
      if (!firsts.length || g.events.at(-1)?.type === 'deal') firsts.push(g.first);
      expect(act(g, g.turn, { type: 'bid', v: 0 }, rnd)).toBeNull();
    }
    expect(g.phase).toBe('play');
    expect(g.events.filter((e) => e.type === 'redeal').length).toBe(2);
    expect(g.events.filter((e) => e.type === 'forced').length).toBe(1);
    expect(g.landlord).toBe(g.first);
    expect(g.first).toBe(2);
    expect(g.bidMult).toBe(1);
  });
  it('开了封顶：顶栏倍数和结算一样封顶', () => {
    const g = newGame(rulesFor('classic', { capMult: 16 }), 0, mulberry32(1));
    g.bidMult = 3; g.bombX = 8;
    expect(currentMult(g)).toBe(16);
    const g2 = newGame(CLASSIC, 0, mulberry32(1));
    g2.bidMult = 3; g2.bombX = 8;
    expect(currentMult(g2)).toBe(24);
  });
});

describe('抢地主：叫的人回抢（callerReRob）', () => {
  const R = rulesFor('classic', { bidMode: 'rob', callerReRob: true });
  const start = () => { const rnd = mulberry32(9); const g = newGame(R, 0, rnd); return { g, rnd }; };
  it('A 叫、B 抢、C 不抢：A 还能再抢一次，抢了 A 当地主、×4', () => {
    const { g, rnd } = start();
    expect(act(g, 0, { type: 'bid', v: 1 }, rnd)).toBeNull();
    expect(act(g, 1, { type: 'bid', v: 1 }, rnd)).toBeNull();
    expect(act(g, 2, { type: 'bid', v: 0 }, rnd)).toBeNull();
    expect(g.phase).toBe('bid');
    expect(g.turn).toBe(0);
    expect(act(g, 0, { type: 'bid', v: 1 }, rnd)).toBeNull();
    expect(g.landlord).toBe(0);
    expect(g.bidMult).toBe(4);
  });
  it('A 回抢时选不抢：最后抢的 B 当地主、×2', () => {
    const { g, rnd } = start();
    act(g, 0, { type: 'bid', v: 1 }, rnd); act(g, 1, { type: 'bid', v: 1 }, rnd); act(g, 2, { type: 'bid', v: 0 }, rnd);
    expect(act(g, 0, { type: 'bid', v: 0 }, rnd)).toBeNull();
    expect(g.landlord).toBe(1);
    expect(g.bidMult).toBe(2);
  });
  it('没人抢：A 直接当地主、×1，不会再问 A', () => {
    const { g, rnd } = start();
    act(g, 0, { type: 'bid', v: 1 }, rnd); act(g, 1, { type: 'bid', v: 0 }, rnd);
    expect(act(g, 2, { type: 'bid', v: 0 }, rnd)).toBeNull();
    expect(g.landlord).toBe(0);
    expect(g.bidMult).toBe(1);
  });
  it('关掉 callerReRob：B 抢完一圈结束，B 当地主', () => {
    const rnd = mulberry32(9);
    const g = newGame(rulesFor('classic', { bidMode: 'rob', callerReRob: false }), 0, rnd);
    act(g, 0, { type: 'bid', v: 1 }, rnd); act(g, 1, { type: 'bid', v: 1 }, rnd); act(g, 2, { type: 'bid', v: 0 }, rnd);
    expect(g.landlord).toBe(1);
  });
});

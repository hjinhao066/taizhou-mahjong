// 斗地主规则页（DDZ.md 第 1 节、第 5 节老大 12-13 定的选项）：例子牌拿引擎认一遍，写的和打的对得上；英文页零汉字；数值跟配置走
import { describe, expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { setLang } = await import('../src/client/ddz/i18n');
const { ddzRulesHTML, EXAMPLES, KICKER_BAD, KICKER_OK, handText } = await import('../src/client/ddz/rules');
const { CLASSIC, rulesFor } = await import('../src/games/ddz/rules');
const { parseAll, beats, pickCombo } = await import('../src/games/ddz/combo');
const { parseRanks, pickIds, deckSize } = await import('../src/games/ddz/cards');

const deck = Array.from({ length: deckSize(1) }, (_, i) => i);
const combos = (h: string, R = CLASSIC) => parseAll(pickIds(parseRanks(h), deck)!, R);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('规则页：例子牌和引擎一致', () => {
  for (const [k, list] of Object.entries(EXAMPLES)) {
    for (const e of list) {
      it(`${k}：${e.hand} 认成 ${e.type}`, () => {
        expect(combos(e.hand).map((c) => c.type)).toContain(e.type);
      });
    }
  }
  it('正文说可以带的，引擎认', () => {
    for (const h of KICKER_OK) expect(combos(h).length, h).toBeGreaterThan(0);
  });
  it('正文说不行的，引擎拒', () => {
    for (const h of KICKER_BAD) expect(combos(h), h).toEqual([]);
  });
  it('一手几种认法：首出按大的认（333444555666 认成四连飞机）', () => {
    const c = pickCombo(combos('333444555666'))!;
    expect(c.type).toBe('plane');
    expect(c.len).toBe(4);
  });
  it('34567 压不了 3456789（长度不同）', () => {
    const [a] = combos('34567'), [b] = combos('3456789');
    expect(beats(a, b)).toBe(false);
  });
  it('四带二不是炸弹：5555 压得过 6666+3+8', () => {
    const [bomb] = combos('5555');
    const four2 = combos('6666 3 8').find((c) => c.type === 'four2')!;
    expect(beats(bomb, four2)).toBe(true);
  });
  it('例子牌显示：10、大小王', () => {
    setLang('zh');
    expect(handText('333444 X 5')).toBe('333444+小王+5');
    expect(handText('TJQKA')).toBe('10JQKA');
    setLang('en');
    expect(handText('X D')).toBe('BJ+RJ');
  });
});

describe('规则页：第 5 节老大 12-13 定的选项都写着', () => {
  it('中文：叫分默认、抢地主房主可选、3 次没人叫、叫的人能再抢、不封顶、四带二可带一对', () => {
    setLang('zh');
    const s = text(ddzRulesHTML(CLASSIC));
    expect(s).toContain('叫分（默认）');
    expect(s).toContain('抢地主（房主在房间里可选）');
    expect(s).toContain('连着 3 次没人叫，第 3 副牌第一个叫的人直接当地主，按 1 分算');
    expect(s).toContain('他再抢就他当');
    expect(s).toContain('倍数不封顶');
    expect(s).toContain('两张单牌可以是一对，如 5555+33');
    expect(s).toContain('每人 17 张，留 3 张底牌');
    expect(s).toContain('倍数 3 × 2 × 2 × 2 = 24，地主赢 +48，两个农民各 −24');
  });
  it('配置变了文字跟着变：封顶、四带二不带对、叫的人不能再抢', () => {
    setLang('zh');
    const s = text(ddzRulesHTML({ ...CLASSIC, capMult: 16, fourTwoPair: false, callerReRob: false }));
    expect(s).toContain('倍数最高 16 倍');
    expect(s).toContain('= 16，地主赢 +32');
    expect(s).not.toContain('可以是一对');
    expect(s).not.toContain('他再抢就他当');
  });
  it('在房间里标出本房间用哪种叫法', () => {
    setLang('zh');
    expect(text(ddzRulesHTML(rulesFor('classic', { bidMode: 'rob' }), 'rob'))).toMatch(/抢地主（房主在房间里可选） 本房间/);
    expect(text(ddzRulesHTML(CLASSIC, 'score'))).toMatch(/叫分（默认） 本房间/);
    expect(text(ddzRulesHTML(CLASSIC))).not.toContain('本房间');
  });
  it('英文页一个汉字都没有，选项也都在', () => {
    setLang('en');
    const s = text(ddzRulesHTML(CLASSIC, 'score'));
    expect(s.match(/[　-鿿＀-￯]/g)).toBeNull();
    for (const w of ['Bidding (default)', 'Grab (host can switch in the room)', 'After 3 deals in a row with no bid', 'grabbing back makes them the landlord', 'no cap', '5555+33', 'This room', '= 24: the landlord wins +48, each peasant −24']) expect(s).toContain(w);
  });
});

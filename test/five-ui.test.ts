// 好友五局小赛的界面片段（src/client/five-ui.ts）：局号、大厅分段、第 1–4 局赛况、第 5 局成绩单；
// 中英文、并列、长名、特殊字符、空局、观战（没有 mine）、主按钮文案。
import { describe, expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { setLang, DICT } = await import('../src/client/i18n');
const ui = await import('../src/client/five-ui');

const svg = (k: string) => `<svg data-k="${k}"></svg>`;
const CJK = /[㐀-鿿]/;
const row = (o: Partial<any> = {}): any => ({ name: 'A', bot: false, mine: false, net: 0, wins: 0, best: 0, streak: 0, comeback: 0, scores: [0, 0, 0, 0, 0], rank: 1, ...o });
const rows3 = () => [
  row({ name: 'Ann', net: 8, wins: 2, best: 8, streak: 3, comeback: 9, scores: [-6, 2, 0, 8, 4], rank: 1 }),
  row({ name: 'Me', mine: true, net: 3, wins: 1, best: 5, scores: [1, 1, 1, 1, -1], rank: 2 }),
  row({ name: 'Bot', bot: true, net: 3, wins: 0, best: 2, scores: [0, 0, null, 3, 0], rank: 2 }),
];
const five = (o: any = {}): any => ({ count: 5, done: true, rows: rows3(), ...o });

describe('局号和大厅分段', () => {
  it('局号：进行中 count+1，结算 count，夹在 1..5', () => {
    setLang('zh');
    expect(ui.fiveNo({ five: five({ count: 0, done: false }), stage: 'playing' })).toBe(1);
    expect(ui.fiveNo({ five: five({ count: 2, done: false }), stage: 'playing' })).toBe(3);
    expect(ui.fiveNo({ five: five({ count: 2, done: false }), stage: 'result' })).toBe(2);
    expect(ui.fiveNo({ five: five({ count: 5 }), stage: 'result' })).toBe(5);
    expect(ui.fiveNo({ five: five({ count: 5 }), stage: 'playing' })).toBe(5);
    expect(ui.fiveHandLabel({ five: five({ count: 1, done: false }), stage: 'playing' })).toBe('第 2/5 局');
    setLang('en');
    expect(ui.fiveHandLabel({ five: five({ count: 1, done: false }), stage: 'playing' })).toBe('Round 2/5');
  });
  it('房主能点（data-act=five，data-v 0/1），别人只看当前值；普通桌默认散局', () => {
    setLang('zh');
    const host = ui.fiveSeg({ stage: 'lobby' }, true);
    expect(host).toContain('data-act="five" data-v="0"');
    expect(host).toContain('data-act="five" data-v="1"');
    expect(host).toMatch(/class="seg on" data-act="five" data-v="0" aria-pressed="true"/);
    expect(ui.fiveSeg({ five: { count: 0, done: false, rows: [] } }, true)).toMatch(/class="seg on" data-act="five" data-v="1"/);
    const guest = ui.fiveSeg({ five: { count: 0, done: false, rows: [] } }, false);
    expect(guest).not.toContain('data-act');
    expect(guest).toContain('<b>五局赛</b>');
  });
  it('已有计数（作废一局回大厅）：房主也只读，显示已打几局；英文是 5 rounds 不是 Best of 5', () => {
    setLang('zh');
    const locked = ui.fiveSeg({ stage: 'lobby', five: { count: 2, done: false, rows: [] } }, true);
    expect(locked).not.toContain('data-act');
    expect(locked).toContain('<b>五局赛</b>');
    expect(locked).toContain('已打 2/5 局');
    expect(ui.fiveSeg({ five: { count: 0, done: false, rows: [] } }, true)).toContain('data-act="five"');
    setLang('en');
    expect(ui.fiveSeg({ five: { count: 1, done: false, rows: [] } }, true)).toContain('<b>5 rounds</b>');
    expect(ui.fiveSeg({}, true)).not.toContain('Best of');
  });
  it('分享入口说明匿名（按钮提示）', () => {
    setLang('zh');
    expect(ui.fiveReport(five(), { svg, rawOpen: false, busy: false })).toMatch(/data-act="shareFive"[^>]*title="[^"]*匿名/);
    setLang('en');
    expect(ui.fiveReport(five(), { svg, rawOpen: false, busy: false })).toMatch(/data-act="shareFive"[^>]*title="[^"]*[Aa]nonymous/);
  });
  it('主按钮文案：第五局「再赛五局」，其余「下一局」，英文也不带中文', () => {
    setLang('zh');
    expect(ui.fiveNextLabel({ five: five() })).toBe('再赛五局');
    expect(ui.fiveNextLabel({ five: five({ count: 3, done: false }) })).toBe('下一局');
    expect(ui.fiveNextLabel({})).toBe('下一局');
    setLang('en');
    expect(ui.fiveNextLabel({ five: five() })).toBe('Play 5 more');
  });
});

describe('第 1–4 局赛况', () => {
  it('本人排名、分数、可展开；展开才有榜', () => {
    setLang('zh');
    const f = five({ count: 2, done: false });
    const closed = ui.fiveStrip(f, false, svg);
    expect(closed).toContain('2/5');
    expect(closed).toContain('你第 2 名');
    expect(closed).toContain('+3');
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain('id="five-board"');
    const open = ui.fiveStrip(f, true, svg);
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('id="five-board"');
    expect(open.match(/<li class="fr-row[ "]/g)).toHaveLength(3);
  });
  it('观战（没有 mine）显示领先者；空局不出按钮', () => {
    setLang('en');
    const f = five({ count: 1, done: false, rows: rows3().map((r) => ({ ...r, mine: false })) });
    expect(ui.fiveStrip(f, false, svg)).toContain('Leading: Ann');
    const empty = ui.fiveStrip(five({ count: 0, done: false, rows: [] }), false, svg);
    expect(empty).not.toContain('data-act');
    expect(empty).toContain('1/5');
  });
});

describe('第 5 局成绩单', () => {
  const o = { svg, rawOpen: false, busy: false };
  const tie_en = () => five({ rows: [row({ name: 'A', rank: 1, net: 5 }), row({ name: 'B', rank: 1, net: 5 })] });
  it('个人排名、五局分、胜局、全员榜（含并列）、亮点、赛分与累计的区别、分享复制和看原结算', () => {
    setLang('zh');
    const h = ui.fiveReport(five(), o);
    expect(h).toContain('class="five-report"');
    expect(h).toContain('并列第 2 名');
    expect(h).toContain('胜 1 局');
    expect(h).toContain('单局最佳 +5');
    expect(h.match(/<li class="fr-row[ "]/g)).toHaveLength(3);
    expect(h).toContain('data-act="shareFive"');
    expect(h).toContain('data-act="copyFive"');
    expect(h).toContain('data-act="fiveRaw"');
    expect(h).toContain('不含房间累计分');
    expect(h).toContain('最大单局');
    expect(h).toContain('3 连庄');
    expect(h).toContain('逆转');
    // 缺席的局是 –，扣分用减号
    expect(h).toContain('>–</i>');
    expect(h).toContain('−6');
    // 并列的两行都带 tie
    expect(h.match(/fr-row mine tie|fr-row tie/g)).toHaveLength(2);
  });
  it('英文整页没有中文', () => {
    setLang('en');
    const h = ui.fiveReport(five(), o);
    expect(h).not.toMatch(CJK);
    expect(ui.fiveStrip(five({ count: 3, done: false }), true, svg)).not.toMatch(CJK);
    expect(ui.fiveSeg({}, true)).not.toMatch(CJK);
    expect(h).toContain('Tied No. 2');
  });
  it('名字转义、长名不截（没有省略号 class）、特殊字符', () => {
    setLang('zh');
    const long = '<img src=x onerror=1>' + '长'.repeat(40);
    const h = ui.fiveReport(five({ rows: [row({ name: long, mine: true, net: 1 })] }), o);
    expect(h).not.toContain('<img');
    expect(h).toContain('&lt;img');
    expect(h).toContain('长'.repeat(40));
  });
  it('没有亮点（都是 0）就不出亮点区；逆转为 0 不显示', () => {
    setLang('zh');
    expect(ui.fiveHighlights([row(), row({ name: 'B' })])).toEqual([]);
    const hl = ui.fiveHighlights(rows3());
    expect(hl.map((x) => x.k)).toEqual(['best', 'streak', 'comeback']);
    expect(ui.fiveReport(five({ rows: [row({ mine: true })] }), o)).not.toContain('class="fr-hl"');
  });
  it('并列最大值：显示第一个名字 + 人数', () => {
    setLang('en');
    const rs = [row({ name: 'X', best: 6 }), row({ name: 'Y', best: 6, rank: 2 }), row({ name: 'Z', best: 1, rank: 3 })];
    expect(ui.fiveHighlights(rs)[0]).toMatchObject({ k: 'best', v: 6, who: 'X', more: 1 });
    expect(ui.fiveReport(five({ rows: rs }), o)).toContain('X +1');
  });
  it('观战（没有 mine）显示冠军；空局给空状态且分享复制不可点', () => {
    setLang('zh');
    const w = ui.fiveReport(five({ rows: rows3().map((r) => ({ ...r, mine: false })) }), o);
    expect(w).toContain('冠军');
    expect(w).toMatch(/data-act="shareFive" disabled/); // 没有「我」，分享模块不出战报
    expect(w).toContain('<h3>全桌排名</h3>');
    expect(w).toContain('本场未参赛，只有参赛者可以分享个人战报。');
    expect(w).not.toContain('<h3>五局成绩</h3>');
    expect(w).not.toContain('冠军并列');
    // 冠军并列：印章和说明都提到并列
    const tie = ui.fiveReport(five({ rows: [row({ name: 'A', rank: 1, net: 5 }), row({ name: 'B', rank: 1, net: 5 })] }), o);
    expect(tie).toContain('并列冠军');
    expect(tie).toContain('冠军并列');
    setLang('en');
    const we = ui.fiveReport(five({ rows: rows3().map((r) => ({ ...r, mine: false })) }), o);
    expect(we).toContain('<h3>Standings</h3>');
    expect(we).toContain('You were not in this match');
    expect(we).not.toMatch(CJK);
    expect(ui.fiveReport(tie_en(), o)).toContain('Joint champions');
    // 有本人：标题和说明都不变
    const mine = ui.fiveReport(five(), o);
    expect(mine).toContain('<h3>Match results</h3>');
    expect(mine).not.toContain('not in this match');
    setLang('zh');
    const e = ui.fiveReport(five({ rows: [] }), o);
    expect(e).toContain('<h3>五局成绩</h3>');
    expect(e).not.toContain('未参赛');
    expect(e).toContain('fr-empty');
    expect(e).toMatch(/data-act="shareFive" disabled/);
    expect(e).toMatch(/data-act="copyFive" disabled/);
  });
  it('分享中（busy）按钮禁用，防重复点；原结算展开状态写进 aria-expanded', () => {
    setLang('zh');
    const b = ui.fiveReport(five(), { ...o, busy: true, rawOpen: true });
    expect(b).toMatch(/data-act="shareFive" disabled/);
    expect(b).toContain('data-act="fiveRaw" aria-expanded="true"');
  });
});

describe('补充 C：离线未准备者不锁房间', () => {
  const seat = (o: any = {}) => ({ bot: false, online: true, ...o });
  // me=0；座 2 是离线真人，座 3 是电脑
  const view = (o: any = {}): any => ({ stage: 'result', me: 0, five: five(),
    seats: [seat(), seat(), seat({ online: false }), seat({ bot: true })], ready: [false, false, false, false], ...o });

  it('offlinePending 的各个条件', () => {
    expect(ui.offlinePending(view())).toBe(true);
    expect(ui.offlinePending(view({ five: five({ done: false, count: 3 }) }))).toBe(false); // 前 4 局不变
    expect(ui.offlinePending(view({ five: undefined }))).toBe(false); // 普通桌
    expect(ui.offlinePending(view({ stage: 'playing' }))).toBe(false);
    expect(ui.offlinePending(view({ ready: [false, false, true, false] }))).toBe(false); // 他已准备再断线：常规
    expect(ui.offlinePending(view({ seats: [seat(), seat(), seat(), seat({ bot: true })] }))).toBe(false); // 人都在
    expect(ui.offlinePending(view({ seats: [seat(), seat(), seat({ bot: true, online: false }), null] }))).toBe(false); // 电脑和空座不算
  });
  it('按钮：未准备显示 skip；已准备且还有在线的人没点显示等待；在线都点齐才再出 skip；人回来恢复常规', () => {
    expect(ui.fiveFoot(view()).kind).toBe('skip');
    const w = ui.fiveFoot(view({ ready: [true, false, false, false] }));
    expect(w).toEqual({ kind: 'wait', names: [1] });
    expect(ui.fiveFoot(view({ ready: [true, true, false, false] })).kind).toBe('skip');
    const back = view({ seats: [seat(), seat(), seat(), seat({ bot: true })] });
    expect(ui.fiveFoot(back).kind).toBe('normal');
    expect(ui.fiveFoot(view({ five: five({ done: false, count: 2 }) })).kind).toBe('normal');
  });
  it('只有 skip 状态的按钮带 data-skip；普通按钮永远不带', () => {
    setLang('zh');
    const skip = ui.fiveNextBtn(view(), 'skip');
    expect(skip).toContain('data-skip="1"');
    expect(skip).toContain('data-act="next"');
    expect(skip).toContain('aria-label="不等离线，重赛"');
    expect(skip).toContain('不等了');
    const norm = ui.fiveNextBtn(view(), 'normal');
    expect(norm).not.toContain('data-skip');
    expect(norm).toContain('再赛五局');
    expect(ui.fiveSkipHint()).toContain('让电脑代打');
    expect(ui.fiveSkipHint()).not.toMatch(/[：:]/);
  });
  it('离线提示没有冒号，英文自然；英文分享按钮就叫 Share，匿名写在说明里', () => {
    setLang('en');
    expect(ui.fiveSkipHint()).not.toContain(':');
    const h = ui.fiveReport(five(), { svg, rawOpen: false, busy: false });
    expect(h).toMatch(/data-act="shareFive"[^>]*aria-label="Share anonymously/);
    expect(h).toMatch(/<\/svg>Share<\/button>/);
    expect(h).toContain('Only these five rounds count toward your match score.');
    expect(h).not.toContain('not the room');
  });
  it('成绩单只在五局终局的结算显示时算「正在显示」（此时不要求转横）', () => {
    expect(ui.fiveReportShown({ stage: 'result', five: five() })).toBe(true);
    expect(ui.fiveReportShown({ stage: 'result', five: five({ done: false, count: 3 }) })).toBe(false);
    expect(ui.fiveReportShown({ stage: 'playing', five: five() })).toBe(false);
    expect(ui.fiveReportShown({ stage: 'result' })).toBe(false);
  });
  it('英文文案无中文', () => {
    setLang('en');
    const skip = ui.fiveNextBtn(view(), 'skip');
    expect(skip).toContain('Play without them');
    expect(skip + ui.fiveSkipHint()).not.toMatch(CJK);
    expect(DICT.en.fiveSkipShort).toBeTruthy();
  });
  it('刚出现的 skip 按钮 600ms 内点不算；离开 skip 状态重新计时', () => {
    ui.fiveFootTrack('normal', 0);
    expect(ui.fiveSkipArmed(10_000)).toBe(false);
    ui.fiveFootTrack('skip', 1000);
    expect(ui.fiveSkipArmed(1300)).toBe(false);
    ui.fiveFootTrack('skip', 1500); // 重画不重新计时
    expect(ui.fiveSkipArmed(1700)).toBe(true);
    ui.fiveFootTrack('wait', 2000);
    ui.fiveFootTrack('skip', 3000);
    expect(ui.fiveSkipArmed(3100)).toBe(false);
    expect(ui.fiveSkipArmed(3700)).toBe(true);
  });
});

describe('词条中英齐全', () => {
  it('five 开头的键两种语言都有', () => {
    const keys = Object.keys(DICT.zh).filter((k) => /^five/.test(k));
    expect(keys.length).toBeGreaterThan(20);
    for (const k of keys) expect((DICT.en as any)[k], k).toBeTruthy();
  });
});

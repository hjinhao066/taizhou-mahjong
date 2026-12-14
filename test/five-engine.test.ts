// 五局小赛纯逻辑（src/engine/five.ts）：流局、连庄、逆转、并列名次、同名、重放、身份
import { describe, expect, it } from 'vitest';
import { comebackOf, fiveBegin, fiveDone, fiveId, fiveRecord, fiveView, type FiveSeat } from '../src/engine/five';

const P = (pid: string, name = pid, extra: Partial<FiveSeat> = {}): FiveSeat => ({ pid, name, bot: false, ...extra });
const seats = [P('a', 'A'), P('b', 'B'), P('c', 'C'), P('d', 'D')];

function play(rounds: { winner: number | null; dealer: number; money: number[] }[], st = seats) {
  let f = fiveBegin(undefined, st);
  rounds.forEach((h, i) => { fiveRecord(f, 'g' + i, h, st); if (i < rounds.length - 1) f = fiveBegin(f, st); });
  return f;
}

describe('逆转 / 战报数字', () => {
  it('-6,+2,0,+8,-1：净 +3、最佳 +8、逆转 9', () => {
    const sc = [-6, 2, 0, 8, -1];
    expect(comebackOf(sc)).toBe(9);
    const f = play(sc.map((m) => ({ winner: null, dealer: 0, money: [m, -m, 0, 0] })));
    const row = fiveView(f, true, 'pa').rows.find((r) => r.name === 'A')!;
    expect(row).toMatchObject({ net: 3, best: 8, comeback: 9, scores: sc });
  });
  it('没由负转正 / 一直为正：逆转 0；全负时 best 含负值', () => {
    expect(comebackOf([-3, 1])).toBe(0);
    expect(comebackOf([2, 3])).toBe(0);
    const f = play([-5, -2].map((m) => ({ winner: null, dealer: 0, money: [m, 1, 1, 1] })));
    expect(fiveView(f, true, null).rows.find((r) => r.name === 'A')!.best).toBe(-2);
  });
});

describe('记分规则', () => {
  it('流局算一局；流局打断连庄；连庄赛内最长', () => {
    const w = (winner: number | null, dealer: number) => ({ winner, dealer, money: [0, 1, 2, 3].map((s) => (winner === null ? 0 : s === winner ? 3 : -1)) });
    const f = play([w(0, 0), w(0, 0), w(null, 0), w(0, 0), w(1, 0)]);
    const v = fiveView(f, true, 'pa');
    expect(v.count).toBe(5);
    expect(v.done).toBe(true);
    const a = v.rows.find((r) => r.name === 'A')!;
    expect(a.streak).toBe(2); // 连胡两把，流局断开，后面只有 1
    expect(a.wins).toBe(3);
    expect(a.scores).toEqual([3, 3, 0, 3, -1]);
  });
  it('并列同名次 1,1,3；同分保持入局先后', () => {
    const f = play([{ winner: 0, dealer: 0, money: [2, 2, -2, -2] }]);
    expect(fiveView(f, true, null).rows.map((r) => [r.name, r.rank])).toEqual([['A', 1], ['B', 1], ['C', 3], ['D', 3]]);
  });
  it('中途新人前面是 null；前任保留原分；接替者从零记；换座分跟人', () => {
    const f = fiveBegin(undefined, seats);
    fiveRecord(f, 'g0', { winner: 0, dealer: 0, money: [3, -1, -1, -1] }, seats);
    // D 走了，E 坐 D 的座位；A 和 B 换座
    const next = [seats[1], seats[0], seats[2], P('e', 'E')];
    fiveBegin(f, next);
    fiveRecord(f, 'g1', { winner: 1, dealer: 1, money: [5, -2, -2, -1] }, next);
    const v = fiveView(f, true, 'pe');
    const by = (n: string) => v.rows.find((r) => r.name === n)!;
    expect(by('A').scores).toEqual([3, -2]); // 换到 1 座，分跟人
    expect(by('B').scores).toEqual([-1, 5]);
    expect(by('D').scores).toEqual([-1, null]); // 前任保留
    expect(by('E').scores).toEqual([null, -1]); // 接替者从零
    expect(v.rows.filter((r) => r.mine).map((r) => r.name)).toEqual(['E']);
  });
  it('同名两个人是两行；同号不同 pid 分开；同 pid 换号是新行', () => {
    const st = [P('x', 'Same'), P('y', 'Same'), P('z', 'Z', { uid: 7 }), P('w', 'W')];
    const f = fiveBegin(undefined, st);
    fiveRecord(f, 'g', { winner: null, dealer: 0, money: [1, 2, 3, -6] }, st);
    expect(fiveView(f, true, null).rows.filter((r) => r.name === 'Same')).toHaveLength(2);
    const again = [P('x', 'Same', { uid: 7 }), ...st.slice(1)]; // pid x 登录了账号 7：本房以 pid 为准，和 z 的账号 7 不是一行，也不是原来的游客 x
    fiveBegin(f, again);
    expect(new Set(f.cur!.map((c) => c!.id)).size).toBe(4);
    expect(f.cur![0]!.id).not.toBe(f.cur![2]!.id);
    expect(f.cur![0]!.id).not.toBe(fiveId(st[0]));
  });
  it('同账号两台设备（两个 pid）同时入座：各一行，各认各的 mine，合计为零', () => {
    const st = [P('d1', 'Me', { uid: 1 }), P('d2', 'Me', { uid: 1 }), P('c', 'C'), P('d', 'D')];
    const f = fiveBegin(undefined, st);
    fiveRecord(f, 'g', { winner: 0, dealer: 0, money: [27, -10, -7, -10] }, st);
    const v0 = fiveView(f, true, fiveId(st[0])), v1 = fiveView(f, true, fiveId(st[1]));
    expect(v0.rows).toHaveLength(4);
    expect(v0.rows.reduce((t, r) => t + r.net, 0)).toBe(0);
    expect(v0.rows.filter((r) => r.mine).map((r) => r.net)).toEqual([27]);
    expect(v1.rows.filter((r) => r.mine).map((r) => r.net)).toEqual([-10]);
  });
  it('同 pid 中途换号：分记在开局那个人（名字也是他的）名下，新人下一局才有新行', () => {
    const f = fiveBegin(undefined, seats.map((x, i) => (i === 0 ? P('a', 'Old', { uid: 1 }) : x)));
    const swapped = [P('a', 'New', { uid: 55 }), ...seats.slice(1)];
    fiveRecord(f, 'g0', { winner: 0, dealer: 0, money: [27, -10, -7, -10] }, swapped);
    const v = fiveView(f, true, fiveId(swapped[0]));
    expect(v.rows.map((r) => [r.name, r.net, r.mine])).toEqual([['Old', 27, false], ['C', -7, false], ['B', -10, false], ['D', -10, false]]);
    fiveBegin(f, swapped);
    fiveRecord(f, 'g1', { winner: null, dealer: 0, money: [1, -1, 0, 0] }, swapped);
    const v2 = fiveView(f, true, fiveId(swapped[0]));
    expect(v2.rows.find((r) => r.name === 'New')!.scores).toEqual([null, 1]);
    expect(v2.rows.find((r) => r.name === 'Old')!.scores).toEqual([27, null]);
  });
  it('开局的电脑被真人顶替：前任仍是电脑、名字不变', () => {
    const f = fiveBegin(undefined, [P('a', 'A'), P('b', 'B'), P('c', 'C'), { pid: 'bot1', name: '电脑', bot: true }]);
    fiveRecord(f, 'g', { winner: 3, dealer: 3, money: [-1, -1, -1, 3] }, [...seats.slice(0, 3), P('h', 'Human')]);
    const r = fiveView(f, true, null).rows[0];
    expect(r).toMatchObject({ name: '电脑', bot: true, net: 3 });
  });
  it('同一个人改名：行名同步', () => {
    const f = fiveBegin(undefined, seats);
    fiveRecord(f, 'g', { winner: 0, dealer: 0, money: [3, -1, -1, -1] }, [P('a', 'A2'), ...seats.slice(1)]);
    expect(fiveView(f, true, null).rows.map((r) => r.name)).toContain('A2');
    expect(fiveView(f, true, null).rows.map((r) => r.name)).not.toContain('A');
  });
  it('同一局重放、打满后迟到的结算不重复记', () => {
    const f = fiveBegin(undefined, seats);
    const h = { winner: 0, dealer: 0, money: [3, -1, -1, -1] };
    expect(fiveRecord(f, 'g', h, seats)).toBe(true);
    expect(fiveRecord(f, 'g', h, seats)).toBe(false);
    expect(f.n).toBe(1);
    for (let i = 0; i < 4; i++) { fiveBegin(f, seats); fiveRecord(f, 'h' + i, h, seats); }
    expect(fiveDone(f)).toBe(true);
    expect(fiveRecord(f, 'late', h, seats)).toBe(false);
    expect(f.n).toBe(5);
    expect(fiveBegin(f, seats)).not.toBe(f); // 打满后再开局是新赛
  });
  it('view：非结算页 rows 为空；无身份字段；特殊字符名字原样', () => {
    const st = [P('p-1', '<b>"&‮'), ...seats.slice(1)];
    const f = fiveBegin(undefined, st);
    fiveRecord(f, 'g', { winner: 0, dealer: 0, money: [3, -1, -1, -1] }, st);
    expect(fiveView(f, false, null)).toEqual({ count: 1, done: false, rows: [] });
    const v = fiveView(f, true, null);
    expect(Object.keys(v.rows[0]).sort()).toEqual(['bot', 'best', 'comeback', 'mine', 'name', 'net', 'rank', 'scores', 'streak', 'wins'].sort());
    expect(JSON.stringify(v)).not.toContain('p-1');
    expect(fiveView(undefined, true, null)).toEqual({ count: 0, done: false, rows: [] });
  });
});

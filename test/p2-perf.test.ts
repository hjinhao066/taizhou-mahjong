// 第一轮挖虫留下的性能 P2（dir4 P2-05、06、10、11）：固定策略回放，修前失败、修后通过，修前修后数字写进回执
import { describe, expect, it } from 'vitest';
import { playHumans } from './helpers';

describe('dir4 P2-10 全真人局', () => {
  it('不安排电脑催促（桌上没电脑就不排催促计时）', () => {
    let sets = 0;
    const { r, acts } = playHumans(1, 1, (f) => { const st = f.io.setTimer; f.io.setTimer = (ms, cb) => { sets++; return st(ms, cb); }; });
    console.log(`P2-10 一局：动作 ${acts}，setTimer ${sets}`);
    expect((r as any).nagAt).toBe(Infinity);
    expect(sets).toBeLessThanOrEqual(acts + 10);
  });
});

describe('dir4 P2-05 每条状态都带历史和模型目录', () => {
  it('打牌中的状态不带房间历史（前端不用）和模型目录（打牌中不能换电脑）；21 局回放第 21 局字节数降一半以上', () => {
    const m = [{ id: 'rule', label: '规则', paid: false, ready: true }, ...Array.from({ length: 12 }, (_, i) => ({ id: 'model-' + i, label: 'Model number ' + i, paid: true, ready: true }))];
    const { f } = playHumans(21, 1, (f) => { f.io.models = () => m; });
    const bytes = new Map<number, number>();
    let playingWithExtra = 0;
    for (const e of f.log) {
      if (e.m.t !== 'state') continue;
      bytes.set(e.m.handNo, (bytes.get(e.m.handNo) ?? 0) + JSON.stringify(e.m).length);
      if (e.m.stage === 'playing' && (e.m.history !== undefined || e.m.models !== undefined)) playingWithExtra++;
    }
    console.log(`P2-05 状态字节：第 1 局 ${bytes.get(1)}，第 21 局 ${bytes.get(21)}；打牌中带历史或模型目录的状态 ${playingWithExtra} 条`);
    expect(playingWithExtra).toBe(0);
    expect(bytes.get(21)!).toBeLessThan(BASE_21 / 2);
  });
});
const BASE_21 = 1430789; // 修前代码跑出来的第 21 局状态总字节

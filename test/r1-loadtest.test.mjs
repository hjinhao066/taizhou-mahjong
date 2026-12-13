// 第一轮挖虫 dir4 P1-04：压测客户端收到无关状态（观众进场、人数变化）不能重排出牌计时
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionKey, timerGate } from '../loadtest/gate.mjs';

afterEach(() => vi.useRealTimers());
const state = (o = {}) => ({ t: 'state', stage: 'playing', handNo: 1, me: 0, host: true, seats: [1, 1, 1, 1], ready: [false, false, false, false], watchers: 0,
  game: { seq: 7, phase: 'play', turn: 0, legal: { discard: [1], responded: false } }, ...o });

describe('dir4 P1-04 压测计时', () => {
  it('思考 300ms 时，每 150ms 来一条只改观战人数的状态：动作仍在 300ms 发出', () => {
    vi.useFakeTimers();
    const gate = timerGate();
    let timer = null, firedAt = -1;
    const t0 = Date.now();
    const onState = (m) => {
      if (gate.same(m) && timer) return;
      clearTimeout(timer);
      timer = setTimeout(() => { timer = null; gate.fired(); firedAt = Date.now() - t0; }, 300);
    };
    onState(state());
    for (let i = 1; i <= 500 && firedAt < 0; i++) { vi.advanceTimersByTime(150); onState(state({ watchers: i })); }
    expect(firedAt).toBe(300);
  });
  it('真换了待办动作（步数、阶段、轮到谁、回应、准备、局号）就重排', () => {
    const a = actionKey(state());
    expect(actionKey(state({ watchers: 9, seats: [1, 1, 1, 1] }))).toBe(a);
    for (const m of [state({ handNo: 2 }), state({ ready: [true, false, false, false] }), state({ stage: 'result' }),
      state({ game: { seq: 8, phase: 'play', turn: 0, legal: {} } }), state({ game: { seq: 7, phase: 'claim', turn: 0, legal: { responded: true } } })]) {
      expect(actionKey(m)).not.toBe(a);
    }
  });
});

it('断线时仍在线的人数小于抽样目标，不重复断同一个座位', async () => {
  const { reconnectBatch } = await import('../loadtest/gate.mjs');
  expect(reconnectBatch(['a', 'b', 'c'], 4)).toEqual(['a', 'b', 'c']);
  expect(reconnectBatch([0, 1, 2, 3, 4, 5, 6, 7], 2)).toEqual([0, 4]);
  expect(reconnectBatch([], 10)).toEqual([]);
});

// 斗地主单人房：第一局随机过座位就记住，第一局作废重开不再重新随机（规则会话 12-14，照麻将 -58 的做法）
import { afterEach, describe, expect, it } from 'vitest';
import { fakeIO } from './helpers';
import { DdzRoom } from '../src/server/ddzRoom';
import { FOUR_ENABLED } from '../src/games/ddz/rules';

afterEach(() => { DdzRoom.allowFour = FOUR_ENABLED; });

describe('斗地主单人房随机座位', () => {
  for (const game of ['ddz', 'ddz4'] as const) {
    it(`${game === 'ddz' ? '三人' : '四人'}：第一局作废重开，保留原座位，不重新随机`, () => {
      let moved = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const f = fakeIO(seed);
        const r = DdzRoom.create('61365', f.io, undefined, game === 'ddz4' ? 'four' : 'classic');
        r.connect('A-aaaaaaaaaaaaaaaa', 'A');
        expect(r.handle('A-aaaaaaaaaaaaaaaa', { t: 'start' })).toBeNull();
        const s = r.seatOf('A-aaaaaaaaaaaaaaaa');
        if (s !== 0) moved++;
        f.run(r.timing.voidMs * 2); // 电脑先叫或出，轮到真人后干等满时限，这局作废回大厅
        expect(r.d.stage).toBe('lobby');
        expect(r.d.handNo).toBe(0);
        r.connect('A-aaaaaaaaaaaaaaaa', 'A');
        expect(r.handle('A-aaaaaaaaaaaaaaaa', { t: 'start' })).toBeNull();
        expect(r.seatOf('A-aaaaaaaaaaaaaaaa')).toBe(s);
      }
      expect(moved).toBeGreaterThan(10); // 第一次确实随机过
    });
  }
});

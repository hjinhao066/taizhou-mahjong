// 12-13：电脑接话的三句（p22–p24）也补录了真人配音；12-14 加赖子梗 p25–p27（菜单里能选）。配音共 28 句；
// check-voice 要求这 28 句 × 中英 × 4 个声音都在。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { voiceKeys } from '../scripts/check-voice.mjs';
import { PHRASES, QUICK_COUNT, VOICED_COUNT } from '../src/engine/chat';

describe('配音 key', () => {
  it('快捷语 22 句 + 赖子梗 3 句可点，28 句都有配音（含电脑接话三句、赖子梗 p25–p27）', () => {
    expect(QUICK_COUNT).toBe(22);
    expect(VOICED_COUNT).toBe(PHRASES.length);
    const keys = voiceKeys();
    for (const k of ['p0', 'p21', 'p22', 'p23', 'p24', 'p25', 'p27', 'hu', 't-m1', 'streak-break']) expect(keys).toContain(k);
    expect(keys).toHaveLength(78);
    expect(keys).not.toContain('p28');
  });
  it('playVoice 放到 VOICED_COUNT 为止，不再在 QUICK_COUNT 截断', () => {
    const main = readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('if (i >= VOICED_COUNT) return;');
    expect(main).not.toContain('if (i >= QUICK_COUNT) return;');
  });
});

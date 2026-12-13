// 老大 12-12：结算页每个胡数、番数项都能点到规则里对应的那一条；中文界面「得」都括注「（赖子）」
import { describe, expect, it } from 'vitest';
(globalThis as any).document = { documentElement: {} };
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
const { setLang, itemText } = await import('../src/client/i18n');
const { rulesHTML, RULE_IDS } = await import('../src/client/rules');
const { anchorOf } = await import('../src/client/settle');
const { tutorialPages } = await import('../src/client/tutorial');
const { DEFAULT_RULES: R, rulesFor } = await import('../src/engine/config');
const { act, newGame, waitingOn } = await import('../src/engine/game');
const { decide } = await import('../src/engine/ai');
const { mulberry32 } = await import('../src/engine/tiles');

/** 真打出来的各种结算项（四种规则组合各打一批），外加几种少见的 */
function realItems() {
  const items: any[] = [];
  for (const [v, w] of [[16, true], [13, true], [16, false], [13, false]] as const) {
    for (let seed = 1; seed <= 150; seed++) {
      const g = newGame(seed % 4, mulberry32(seed * 13 + v), rulesFor(v, undefined, w));
      for (let i = 0; g.phase !== 'over' && i < 3000; i++) { const s = waitingOn(g)[0]; act(g, s, decide(g, s)!); }
      for (const p of g.result?.players ?? []) items.push(...p.score.items);
    }
  }
  for (const k of ['kongBloom', 'robKong', 'lastTile', 'bigHook', 'selfDrawWild', 'fourWinds', 'pure', 'mixed', 'ping', 'natural']) items.push({ label: k, k, fan: 1 });
  items.push({ label: 'allPungs', k: 'allPungs', hu: 2 }); // RULES v2：碰碰胡是加 2 胡，不是番
  for (const k of ['single', 'closed', 'edge', 'selfDraw']) items.push({ label: k, k, hu: 2 });
  items.push({ label: '3 张得', k: 'wilds', n: 3, hu: R.loserWild3.hu, fan: R.loserWild3.fan }, { label: '无得', k: 'wilds', n: 0, fan: 1 }, { label: '2 张得', k: 'wilds', n: 2, fan: 1 });
  items.push({ label: '4 张花满贯', k: 'manguan', n: 4 });
  return items;
}

describe('结算页的番名、胡数项能跳到规则锚点', () => {
  const items = realItems();
  for (const lang of ['zh', 'en'] as const) {
    it(`每个能点的项在规则页（16/13、有无得）都有对应的锚点（${lang}）`, () => {
      setLang(lang);
      const html16 = rulesHTML(16, true), htmlNw = rulesHTML(16, false);
      let n = 0;
      for (const it of items) {
        for (const col of ['hu', 'fan'] as const) {
          if (col === 'hu' ? !it.hu : !it.fan && it.k !== 'manguan') continue;
          const a = anchorOf(it, col);
          // 普通的刻、杠在番数里没有番就不出现；其余都要能点
          expect(a, `${it.k} ${col}`).not.toBe('');
          expect(RULE_IDS).toContain(a);
          const noWildItem = !['wilds', 'natural', 'selfDrawWild'].includes(it.k) || (it.k === 'wilds' && it.n === 0);
          expect(html16.includes(`id="rule-${a}"`), `${a} 不在规则页`).toBe(true);
          if (noWildItem && a !== 'fan-wilds0') expect(htmlNw.includes(`id="rule-${a}"`), `${a} 不在无赖子规则页`).toBe(true);
          n++;
        }
      }
      expect(n).toBeGreaterThan(100);
      // 每个锚点只出现一次
      for (const id of RULE_IDS) expect(html16.split(`id="rule-${id}"`).length - 1, id).toBeLessThanOrEqual(1);
    });
  }

  it('混一色用老大要的大白话，带例子', () => {
    setLang('zh');
    // RULES v2：混一色 1 番、清一色 3 番
    expect(rulesHTML(16, true)).toContain('整手牌只有一种花色（万、条、筒里的一种），再加上东南西北中发这类字牌，1 番；完全没有字牌就是清一色，3 番');
  });
});

describe('中文界面「得」括注「（赖子）」', () => {
  const ALLOWED = [/掷两颗骰子得 N/g, /再掷得 S/g, /看得更清楚/g, /得 = 赖子/g, /也叫<b>赖子<\/b>/g];
  const bare = (html: string) => {
    let s = html;
    for (const a of ALLOWED) s = s.replace(a, '');
    return s.match(/.{0,12}得(?!（赖子）).{0,6}/g) ?? [];
  };
  it('结算项', () => {
    setLang('zh');
    expect(itemText({ label: '', k: 'wilds', n: 0 })).toBe('手里无得（赖子）');
    expect(itemText({ label: '', k: 'wilds', n: 2 })).toBe('2 张得（赖子）');
    expect(itemText({ label: '', k: 'natural', n: 1 })).toBe('得（赖子）还原 ×1');
    expect(itemText({ label: '', k: 'selfDrawWild' })).toBe('自摸得（赖子）');
    setLang('en');
    expect(itemText({ label: '', k: 'wilds', n: 0 })).toBe('No Wilds in hand');
  });
  it('规则页四种组合', () => {
    setLang('zh');
    for (const t of [16, 13] as const) for (const w of [true, false]) expect(bare(rulesHTML(t, w)), `${t} ${w}`).toEqual([]);
  });
});
void tutorialPages;

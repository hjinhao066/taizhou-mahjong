// 五局小赛分享（plan D）：匿名、并列、无逆转不报、中英文、4~20 人不裁切、分享/下载/复制各降级、取消不转发
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyFive, fiveModel, fiveText, shareFive } from '../src/client/five-share';
import type { FiveRow, FiveView } from '../src/engine/five';

const SECRET = ['张三丰', 'Alice<script>', 'u12345', 'ROOM-8Q7Z', 'https://x.example/r/ABCD', '🀄名\n字'];
const CJK = /[㐀-鿿]/;
const row = (o: Partial<FiveRow> & { net: number }): FiveRow => ({
  name: 'x', bot: false, mine: false, wins: 1, best: 2, streak: 0, comeback: 0, scores: [1, 1, 1, 1, 1], rank: 1, ...o,
});
/** 计划里的例子：-6,+2,0,+8,-1 → +3，单局最佳 +8，逆转 9 */
function sample(extra: Partial<FiveView> = {}): FiveView {
  return {
    count: 5, done: true, rows: [
      row({ name: SECRET[0], net: 12, rank: 1, scores: [3, 3, 3, 3, 0], best: 3, streak: 3 }),
      row({ name: SECRET[1], net: 3, rank: 2, mine: true, scores: [-6, 2, 0, 8, -1], best: 8, wins: 2, comeback: 9 }),
      row({ name: SECRET[2], bot: true, net: -5, rank: 3, scores: [1, 1, -9, 1, 1], best: 1 }),
      row({ name: SECRET[3], bot: true, net: -10, rank: 4, scores: [2, -3, 6, -9, -6], best: 6 }),
    ], ...extra,
  };
}
const many = (n: number): FiveView => ({
  count: 5, done: true,
  rows: Array.from({ length: n }, (_, i) => row({ name: `真名${i}`, net: 40 - i * 2, rank: i + 1, mine: i === 2, bot: i % 3 === 0, scores: [i, -i, 10, -10, 100 - i] })),
});

// ---- 假 canvas：记下所有 fillText ----
let texts: { text: string; x: number; y: number; size: number; align: string }[];
let canvases: { width: number; height: number; blob: Blob | null }[];
function fakeCtx() {
  const store: Record<string, unknown> = { font: '10px x' };
  return new Proxy(store, {
    get(t, p: string) {
      if (p === 'fillText') return (text: string, x: number, y: number) => { texts.push({ text, x, y, size: parseFloat(String(t.font).match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '10'), align: String(t.textAlign ?? 'left') }); };
      if (p === 'measureText') return (s: string) => ({ width: s.length * parseFloat(String(t.font).match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '10') * 0.55 });
      if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (p in t) return t[p];
      return () => {};
    },
    set(t, p: string, v) { t[p] = v; return true; },
  });
}
let blobOk = true;
function installDom(opts: { download?: boolean; execCopy?: boolean | 'throw' } = {}) {
  const anchors: any[] = [];
  const doc: any = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        const cv: any = { width: 0, height: 0, getContext: () => fakeCtx(), toBlob: (cb: (b: Blob | null) => void) => cb(blobOk ? new Blob(['png'], { type: 'image/png' }) : null) };
        canvases.push(cv);
        return cv;
      }
      if (tag === 'a') { const a: any = { href: '', click: vi.fn(), remove: vi.fn() }; if (opts.download !== false) a.download = ''; anchors.push(a); return a; }
      return { style: {}, setAttribute() {}, select() {}, setSelectionRange() {}, remove() {}, value: '' };
    },
    body: { appendChild() {} },
    execCommand: vi.fn(() => { if (opts.execCopy === 'throw') throw new Error('no'); return opts.execCopy !== false; }),
  };
  (globalThis as any).document = doc;
  return { doc, anchors };
}
const setNav = (n: any) => Object.defineProperty(globalThis, 'navigator', { value: n, configurable: true, writable: true });
const origCreate = URL.createObjectURL, origRevoke = URL.revokeObjectURL;
const strings = () => texts.map((t) => t.text);

beforeEach(() => {
  texts = []; canvases = []; blobOk = true;
  URL.createObjectURL = vi.fn(() => 'blob:x') as any; URL.revokeObjectURL = vi.fn() as any;
});
afterEach(() => { URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke; delete (globalThis as any).document; setNav(undefined); });

describe('数据：什么时候出战报', () => {
  it('无本人 / 未完成 / 空 / 垃圾数据都不出', () => {
    expect(fiveModel(sample({ rows: sample().rows.map((r) => ({ ...r, mine: false })) }), 'zh')).toBeNull();
    expect(fiveModel(sample({ done: false }), 'zh')).toBeNull();
    expect(fiveModel(sample({ rows: [] }), 'en')).toBeNull();
    expect(fiveModel(null, 'zh')).toBeNull();
    expect(fiveModel({ count: 5, done: true } as any, 'zh')).toBeNull();
    expect(fiveText(sample({ done: false }), 'zh')).toBeNull();
  });
  it('脏数据不崩：NaN、null、超大数、缺字段', () => {
    const v = sample();
    v.rows[1] = { ...v.rows[1], net: NaN as any, scores: [null, undefined as any, 'x' as any, 1e9, 3], best: Infinity as any, rank: 'a' as any };
    const t = fiveText(v, 'zh')!;
    expect(t).not.toMatch(/NaN|undefined|Infinity|null/);
    expect(fiveModel({ count: 5, done: true, rows: [{ mine: true } as any] }, 'en')!.rows).toHaveLength(1);
  });
  it('计划里的例子：+3、单局最佳 +8、逆转 9', () => {
    const t = fiveText(sample(), 'zh')!;
    expect(t).toContain('我 第2名 · 总分 +3');
    expect(t).toContain('-6 +2 0 +8 -1');
    expect(t).toContain('单局最佳 +8');
    expect(t).toContain('最大逆转 +9（我）');
  });
});

describe('匿名', () => {
  const clean = (s: string) => { for (const x of SECRET) expect(s).not.toContain(x); expect(s).not.toMatch(/https?:|\/r\/|真名|room/i); };
  for (const lang of ['zh', 'en'] as const) {
    it(`${lang}：文字和画布上都没有真名、房号、链接`, async () => {
      clean(fiveText(sample(), lang)!);
      installDom(); setNav({});
      await shareFive(sample(), lang);
      expect(texts.length).toBeGreaterThan(10);
      clean(strings().join('\n'));
    });
  }
  it('用我 / 牌友 A / 电脑 B 命名，名字顺序按全桌排名', () => {
    const m = fiveModel(sample(), 'zh')!;
    expect(m.rows.map((r) => r.name)).toEqual(['牌友 A', '我', '电脑 B', '电脑 C']);
    expect(fiveModel(sample(), 'en')!.rows.map((r) => r.name)).toEqual(['Friend A', 'Me', 'Bot B', 'Bot C']);
  });
  it('同名、特殊字符的人互相区分，且名字不进模型', () => {
    const v = many(4); v.rows.forEach((r) => (r.name = '同名<b>&"\''));
    const s = JSON.stringify(fiveModel(v, 'zh'));
    expect(s).not.toContain('同名');
    expect(new Set(fiveModel(v, 'zh')!.rows.map((r) => r.name)).size).toBe(4);
  });
});

describe('并列与最佳', () => {
  const tied = (): FiveView => ({ count: 5, done: true, rows: [
    row({ net: 8, rank: 1, mine: true, best: 8, scores: [8, 0, 0, 0, 0] }), row({ net: 8, rank: 1, best: 8, scores: [0, 8, 0, 0, 0] }),
    row({ net: 0, rank: 3, scores: [0, 0, 0, 0, 0], best: 0 }), row({ net: -16, rank: 4, scores: [-8, -8, 0, 0, 0], best: 0 }),
  ] });
  it('1,1,3：并列同名次，下一名跳到 3', () => {
    const m = fiveModel(tied(), 'zh')!;
    expect(m.rows.map((r) => [r.rank, r.tied])).toEqual([[1, true], [1, true], [3, false], [4, false]]);
    expect(fiveText(tied(), 'zh')).toContain('我 并列第1名');
    expect(fiveText(tied(), 'en')).toContain('Me T1');
  });
  it('并列在图上有标记；并列最高单局只写一个名字加「等N人」', async () => {
    installDom(); setNav({});
    await shareFive(tied(), 'zh');
    expect(strings().filter((s) => s === '并列').length).toBe(3); // 英雄区 + 表里两行
    expect(fiveText(tied(), 'zh')).toMatch(/最高单局 \+8（我 等1人）/);
  });
});

describe('无逆转不乱报', () => {
  const plain = () => { const v = sample(); v.rows.forEach((r) => { r.comeback = 0; r.streak = 1; }); return v; };
  it('没有逆转 / 连庄不到 2：文字和图上都没有这两项', async () => {
    for (const lang of ['zh', 'en'] as const) { const t = fiveText(plain(), lang)!; expect(t).not.toMatch(/逆转|comeback|连庄|streak/i); }
    installDom(); setNav({});
    await shareFive(plain(), 'zh');
    expect(strings().join('|')).not.toMatch(/逆转|连庄/);
    expect(strings()).toContain('最高单局');
  });
  it('有逆转才出，图上带数值', async () => {
    installDom(); setNav({});
    await shareFive(sample(), 'zh');
    expect(strings()).toEqual(expect.arrayContaining(['最大逆转', '+9', '最长连庄', '3 局']));
  });
  it('一局都没打过的人不参与最高单局', () => {
    const v = sample({ count: 0 }); v.rows.forEach((r) => { r.scores = []; r.best = 0; r.comeback = 0; r.streak = 0; });
    const t = fiveText(v, 'zh')!;
    expect(t).not.toMatch(/最高单局|单局最佳/);
  });
});

describe('中英文', () => {
  it('英文文字和画布零中文，中文有中文', async () => {
    expect(fiveText(sample(), 'en')!).not.toMatch(CJK);
    expect(fiveText(sample(), 'zh')!).toMatch(CJK);
    installDom(); setNav({});
    await shareFive(sample(), 'en');
    expect(strings().join('')).not.toMatch(CJK);
    expect(strings()).toEqual(expect.arrayContaining(['Five-Round Match', 'Standings', 'Highlights', 'Biggest comeback']));
    texts = [];
    await shareFive(sample(), 'zh');
    expect(strings()).toEqual(expect.arrayContaining(['五局小赛 · 成绩单', '全桌排名']));
  });
  it('lang 传错值按中文', () => { expect(fiveText(sample(), 'fr' as any)).toMatch(CJK); });
});

describe('4~20 位不裁切', () => {
  for (const n of [4, 5, 12, 20]) {
    it(`${n} 位：每个人都画了，所有文字都在画布内，高度随人数增长`, async () => {
      installDom(); setNav({});
      await shareFive(many(n), 'zh');
      const cv = canvases[0];
      expect(cv.width).toBe(1080);
      const names = strings().filter((s) => /^(牌友|电脑) [A-Z]$/.test(s));
      expect(names).toHaveLength(n - 1); // 其余一个是「我」
      expect(strings().filter((s) => s === '我').length).toBeGreaterThanOrEqual(1);
      for (const t of texts) { expect(t.y).toBeGreaterThan(0); expect(t.y).toBeLessThan(cv.height); expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x).toBeLessThanOrEqual(1080); }
      expect(cv.height).toBeGreaterThanOrEqual(900 + n * 70);
      expect(cv.height).toBeLessThan(4000); // 手机浏览器的画布上限内
    });
  }
  for (const lang of ['zh', 'en'] as const) {
    it(`${lang}：20 人第 10–20 名并列 + 五位数净分：英雄区名次和总分不相碰，列表栏不贴`, async () => {
      for (const rank of [10, 20]) {
        const v = many(20);
        v.rows.forEach((r, i) => { r.rank = i < 2 ? i + 1 : rank; r.mine = false; r.net = -99999; r.scores = [-99999, 99999, -99999, 99999, -99999]; });
        v.rows[19].mine = true; v.rows[19].net = -99999; v.rows[0].net = 99999;
        installDom(); setNav({}); texts = [];
        await shareFive(v, lang);
        const hero = texts.filter((t) => t.y === 440 && t.align === 'left');
        const net = texts.find((t) => t.y === 380)!;
        expect(hero.length).toBeGreaterThanOrEqual(2);
        const w = (t: { text: string; size: number }) => t.text.length * t.size * 0.55;
        const heroRight = Math.max(...hero.map((t) => t.x + w(t)));
        expect(heroRight).toBeLessThanOrEqual(net.x - w(net) - 36 + 1); // 总分右对齐，左缘减去
        // 列表：名次（含并列字）不压名字；最后一局格不压总分
        const rows = texts.filter((t) => t.y > 836 && t.align === 'right' && t.size >= 14);
        const nets = rows.filter((t) => t.x === 1080 - 76 - 8);
        for (const n of nets) expect(n.x - w(n)).toBeGreaterThanOrEqual(76 + 372 + (1080 - 76 - 190 - 76 - 372) - 1);
      }
    });
  }
  it('逐局列数跟着数据走：每个人都补齐、不超 9 列', () => {
    const v = many(4); v.rows[0].scores = [1, 2];
    expect(fiveModel(v, 'zh')!.rows.every((r) => r.scores.length === 5)).toBe(true);
    const w = many(4); w.count = 99;
    expect(fiveModel(w, 'zh')!.cols).toBe(9);
  });
});

describe('shareFive：分享 / 下载 / 复制', () => {
  it('支持文件分享：分享 PNG，不下载不复制；画完后只隔微任务就调用 share（保住手势）', async () => {
    const { anchors } = installDom();
    const share = vi.fn(async () => {}), writeText = vi.fn();
    setNav({ share, canShare: () => true, clipboard: { writeText } });
    const p = shareFive(sample(), 'zh');
    let late = false; setTimeout(() => (late = true), 0);
    for (let i = 0; i < 20 && !share.mock.calls.length; i++) await Promise.resolve();
    expect(share).toHaveBeenCalledTimes(1);
    expect(late).toBe(false);
    expect(await p).toBe('shared');
    const arg = (share.mock.calls[0] as any)[0];
    expect(arg.files[0].type).toBe('image/png');
    expect(arg.files[0].name).toBe('five-result.png');
    expect(JSON.stringify(arg)).not.toMatch(/张三丰|http/);
    expect(anchors).toHaveLength(0); expect(writeText).not.toHaveBeenCalled();
  });
  it('取消：不下载、不复制、不再分享文字', async () => {
    const { anchors } = installDom();
    const share = vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }), writeText = vi.fn();
    setNav({ share, canShare: () => true, clipboard: { writeText } });
    expect(await shareFive(sample(), 'zh')).toBe('cancelled');
    expect(share).toHaveBeenCalledTimes(1);
    expect(anchors).toHaveLength(0); expect(writeText).not.toHaveBeenCalled(); expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it('不支持文件分享：下载 PNG', async () => {
    const { anchors } = installDom();
    const share = vi.fn(), writeText = vi.fn();
    setNav({ share, canShare: () => false, clipboard: { writeText } });
    expect(await shareFive(sample(), 'en')).toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    expect(anchors[0].download).toBe('five-result.png'); expect(anchors[0].click).toHaveBeenCalled(); expect(writeText).not.toHaveBeenCalled();
  });
  it('没有 navigator.share / canShare 也能下载', async () => {
    installDom(); setNav({});
    expect(await shareFive(sample(), 'zh')).toBe('downloaded');
  });
  it('分享报错（手势过期等，非取消）：退到下载', async () => {
    installDom();
    setNav({ share: vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); }), canShare: () => true });
    expect(await shareFive(sample(), 'zh')).toBe('downloaded');
  });
  it('不能下载：文字分享；文字分享取消就停', async () => {
    installDom({ download: false });
    const share = vi.fn(async () => {});
    setNav({ share, canShare: () => false });
    expect(await shareFive(sample(), 'zh')).toBe('shared');
    expect((share.mock.calls[0] as any)[0].text).toContain('五局小赛');
    const writeText = vi.fn();
    setNav({ share: vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }), canShare: () => false, clipboard: { writeText } });
    expect(await shareFive(sample(), 'zh')).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });
  it('什么都不支持 → 复制文字；画布出不了图也走文字', async () => {
    installDom({ download: false });
    const writeText = vi.fn(async () => {});
    setNav({ clipboard: { writeText } });
    expect(await shareFive(sample(), 'zh')).toBe('copied');
    expect(writeText).toHaveBeenCalledTimes(1);
    blobOk = false; installDom();
    expect(await shareFive(sample(), 'zh')).toBe('copied');
  });
  it('全失败返回 failed，不抛；无本人 / 未完成直接 failed 且不画图', async () => {
    installDom({ download: false, execCopy: false });
    setNav({ clipboard: { writeText: async () => { throw new Error('denied'); } } });
    expect(await shareFive(sample(), 'zh')).toBe('failed');
    canvases = [];
    expect(await shareFive(sample({ done: false }), 'zh')).toBe('failed');
    expect(await shareFive(sample({ rows: [] }), 'zh')).toBe('failed');
    expect(canvases).toHaveLength(0);
    delete (globalThis as any).document; setNav(undefined);
    expect(await shareFive(sample(), 'zh')).toBe('failed');
  });
});

describe('copyFive', () => {
  it('复制匿名战报', async () => {
    installDom();
    const writeText = vi.fn(async () => {});
    setNav({ clipboard: { writeText } });
    expect(await copyFive(sample(), 'en')).toBe(true);
    const t = (writeText.mock.calls[0] as any)[0] as string;
    expect(t).toContain('Me No. 2'); expect(t).not.toMatch(CJK);
    for (const x of SECRET) expect(t).not.toContain(x);
    expect(canvases).toHaveLength(0); // 只复制文字，不生成图片
  });
  it('没有 clipboard 或被拒：用 execCommand 兜底；都不行返回 false', async () => {
    const { doc } = installDom();
    setNav({ clipboard: { writeText: async () => { throw new Error('denied'); } } });
    expect(await copyFive(sample(), 'zh')).toBe(true);
    expect(doc.execCommand).toHaveBeenCalledWith('copy');
    installDom({ execCopy: false }); setNav({});
    expect(await copyFive(sample(), 'zh')).toBe(false);
    installDom({ execCopy: 'throw' }); setNav({});
    expect(await copyFive(sample(), 'zh')).toBe(false);
    delete (globalThis as any).document;
    expect(await copyFive(sample(), 'zh')).toBe(false);
  });
  it('无本人 / 未完成返回 false 且不碰剪贴板', async () => {
    installDom();
    const writeText = vi.fn();
    setNav({ clipboard: { writeText } });
    expect(await copyFive(sample({ done: false }), 'zh')).toBe(false);
    expect(await copyFive(sample({ rows: sample().rows.map((r) => ({ ...r, mine: false })) }), 'zh')).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });
});

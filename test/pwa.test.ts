// 加到主屏幕全屏、自动更新、扫码进房（包 B）
import { describe, expect, it, vi, afterEach } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import jsQR from 'jsqr';
import { qrMatrix, qrSvg } from '../src/client/qr';
import { createUpdater, holdReload } from '../src/client/pwa';

const root = fileURLToPath(new URL('..', import.meta.url));

/** 把二维码矩阵画成 RGBA 像素（每格 4 像素，四周留 4 格白边），给 jsQR 解 */
function decode(m: boolean[][], scale = 4, quiet = 4): string | null {
  const n = m.length, w = (n + quiet * 2) * scale;
  const px = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!m[y][x]) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + quiet) * scale + dy) * w + (x + quiet) * scale + dx) * 4;
      px[i] = px[i + 1] = px[i + 2] = 0;
    }
  }
  return jsQR(px, w, w)?.data ?? null;
}

describe('二维码（本地生成）', () => {
  it('房间链接编码后解出来一字不差', () => {
    for (const url of [
      'https://mahjong.jinhaohu.com/?room=12345&lang=zh',
      'https://mahjong.jinhaohu.com/?room=98765&lang=en',
      'http://localhost:8787/?room=00001&lang=zh',
    ]) expect(decode(qrMatrix(url))).toBe(url);
  });
  it('各种长度（1–200 字节，含中文）都能解，版本随长度变大', () => {
    let last = 0;
    for (const len of [1, 5, 14, 15, 26, 27, 42, 43, 62, 63, 84, 85, 106, 107, 122, 123, 152, 153, 180, 200]) {
      const s = 'https://x.y/?r=' + 'a1B~'.repeat(60).slice(0, Math.max(0, len - 15));
      const txt = s.slice(0, len);
      const m = qrMatrix(txt);
      expect(decode(m)).toBe(txt);
      expect(m.length).toBeGreaterThanOrEqual(last);
      last = m.length;
    }
    expect(decode(qrMatrix('房间 12345 麻将'))).toBe('房间 12345 麻将');
  });
  it('太长（超过 10 版容量）直接报错，不出一张扫不出来的码', () => {
    expect(() => qrMatrix('x'.repeat(400))).toThrow();
  });
  it('SVG：方形、有白边、只用 path，不引外部资源', () => {
    const svg = qrSvg('https://mahjong.jinhaohu.com/?room=12345&lang=zh');
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 (\d+) \1"/);
    expect(svg).toContain('<path');
    expect(svg).not.toMatch(/href=|url\(|<image|<script/);
  });
});

describe('主屏幕全屏：manifest 和 meta', () => {
  it('重复生成相同的提示词不会触发本地 Worker 热重载', () => {
    const generate = () => execFileSync('node', [root + 'scripts/gen-prompts.mjs'], { stdio: 'pipe' });
    generate();
    const file = root + 'src/server/ai/prompts.gen.ts';
    const before = statSync(file, { bigint: true }).mtimeNs;
    generate();
    expect(statSync(file, { bigint: true }).mtimeNs).toBe(before);
  });
  it('构建出来的 index.html 带 manifest、两个 apple meta、apple-touch-icon、版本号', () => {
    execFileSync('node', [root + 'scripts/build.mjs'], { stdio: 'pipe' });
    const html = readFileSync(root + 'public/index.html', 'utf8');
    expect(html).toMatch(/<link rel="manifest" href="manifest\.webmanifest">/);
    expect(html).toMatch(/<meta name="apple-mobile-web-app-capable" content="yes">/);
    // black-translucent：网页画到状态栏底下，横着打开也铺满整屏（老大 12-13 顶上空一条）。
    // 它单用会让视图短一截（经验库 bugfix G10），要配 pwa.css 里主屏幕应用的根元素至少 100vh，两样缺一不可
    expect(html).toMatch(/<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
    expect(readFileSync(root + 'public/app.css', 'utf8')).toMatch(/@media ?\(display-mode: ?standalone\) ?\{ ?html, ?body ?\{ ?min-height: ?100vh/);
    expect(html).toMatch(/<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png\?v=trio">/);
    expect(html).toMatch(/viewport-fit=cover/);
    const build = html.match(/window\.BUILD="(\d{14})"/)?.[1];
    expect(build).toBeTruthy();
    expect(JSON.parse(readFileSync(root + 'public/version.json', 'utf8'))).toEqual({ build });
  }, 60000);
  it('manifest：standalone、从根目录打开、图标文件都在且是 PNG', () => {
    const man = JSON.parse(readFileSync(root + 'public/manifest.webmanifest', 'utf8'));
    expect(man.display).toBe('standalone');
    expect(man.start_url).toBe('/');
    expect(man.scope).toBe('/');
    expect(man.name).toBeTruthy();
    expect(man.short_name.length).toBeLessThanOrEqual(12);
    const sizes = man.icons.map((i: any) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(man.icons.some((i: any) => i.purpose === 'maskable')).toBe(true);
    for (const ic of [...man.icons, { src: 'icons/apple-touch-icon.png', sizes: '180x180' }]) {
      const f = root + 'public/' + ic.src.split('?')[0];
      expect(existsSync(f)).toBe(true);
      const b = readFileSync(f);
      expect(b.subarray(1, 4).toString()).toBe('PNG');
      const [w, h] = ic.sizes.split('x').map(Number);
      expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([w, h]);
    }
  });
  it('安全区：顶部提示条、二维码面板用 env(safe-area-inset-*) 让开刘海和底部横条', () => {
    const css = readFileSync(root + 'public/app.css', 'utf8');
    expect(css).toMatch(/\.upd[^{]*\{[^}]*safe-area-inset-top/);
    expect(css).toMatch(/\.streakfx/);
  });
});

describe('自动更新：回到前台或每 5 分钟查 /api/health', () => {
  afterEach(() => { vi.useRealTimers(); });
  function rig(opts: { inGame?: boolean; busy?: boolean; own?: string } = {}) {
    let health = { version: '20261212-3', build: opts.own ?? '20261212120000' };
    const calls: string[] = [];
    const st = { inGame: !!opts.inGame, busy: !!opts.busy, reloads: 0, banner: 0, hidden: false };
    const u = createUpdater({
      own: opts.own ?? '20261212120000',
      fetchHealth: async () => { calls.push('health'); return health; },
      inGame: () => st.inGame,
      busy: () => st.busy,
      reload: () => { st.reloads++; },
      showBanner: () => { st.banner++; },
      hidden: () => st.hidden,
    });
    return { u, st, calls, set: (h: Partial<typeof health>) => { health = { ...health, ...h }; } };
  }
  it('版本没变：不重载、不提示', async () => {
    const r = rig();
    await r.u.check();
    await r.u.check();
    expect(r.st.reloads).toBe(0);
    expect(r.st.banner).toBe(0);
  });
  it('不在牌局中、版本变了（构建号或 VERSION 任一变）：静默重载', async () => {
    const a = rig();
    await a.u.check();
    a.set({ build: '20261213090000' });
    await a.u.check();
    expect(a.st.reloads).toBe(1);
    const b = rig();
    await b.u.check();
    b.set({ version: '20261213-1' });
    await b.u.check();
    expect(b.st.reloads).toBe(1);
  });
  it('页面里的构建号和服务器不一样（开着旧页面时已经部署了）：第一次查就发现', async () => {
    const r = rig({ own: '20261201000000' });
    r.set({ build: '20261212120000' });
    await r.u.check();
    expect(r.st.reloads).toBe(1);
  });
  it('在牌局中：只在顶部提示，打完这局再重载', async () => {
    vi.useFakeTimers();
    const r = rig({ inGame: true });
    await r.u.check();
    r.set({ build: '20261213090000' });
    await r.u.check();
    expect(r.st.reloads).toBe(0);
    expect(r.st.banner).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(r.st.reloads).toBe(0);
    r.st.inGame = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(r.st.reloads).toBe(1);
  });
  it('正在打字（聊天框、改名）不重载，打完字再重载', async () => {
    vi.useFakeTimers();
    const r = rig({ busy: true });
    await r.u.check();
    r.set({ build: '20261213090000' });
    await r.u.check();
    expect(r.st.reloads).toBe(0);
    r.st.busy = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(r.st.reloads).toBe(1);
  });
  it('每 5 分钟查一次；回到前台马上查；查失败不报错也不重载', async () => {
    vi.useFakeTimers();
    const r = rig();
    r.u.start();
    await vi.advanceTimersByTimeAsync(1000);
    const n0 = r.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(r.calls.length).toBe(n0 + 1);
    await vi.advanceTimersByTimeAsync(60_000);
    r.u.onVisible();
    await vi.advanceTimersByTimeAsync(10);
    expect(r.calls.length).toBe(n0 + 2);
    // 来回切很快（10 秒内）不重复查
    r.u.onVisible();
    await vi.advanceTimersByTimeAsync(10);
    expect(r.calls.length).toBe(n0 + 2);
    r.u.stop();
    const bad = createUpdater({ own: 'x', fetchHealth: async () => { throw new Error('offline'); }, inGame: () => false, busy: () => false, reload: () => { throw new Error('no'); }, showBanner: () => {}, hidden: () => false });
    await expect(bad.check()).resolves.toBe(false);
  });
  it('后台标签页不查（省电），回到前台才查', async () => {
    vi.useFakeTimers();
    const r = rig();
    r.st.hidden = true;
    r.u.start();
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(r.calls.length).toBe(0);
  });
  it('刷新按钮：先查版本，有没有新版本都重载；查不通或很慢（2 秒）也照样重载', async () => {
    const r = rig({ inGame: true });
    await r.u.refreshNow();
    expect(r.calls.length).toBe(1);
    expect(r.st.reloads).toBe(1); // 牌局中点了也刷
    await r.u.refreshNow();
    expect(r.st.reloads).toBe(1); // 不连着刷两次
    vi.useFakeTimers();
    const slow = createUpdater({ own: 'x', fetchHealth: () => new Promise(() => {}), inGame: () => true, busy: () => true, reload: () => { slowReloads++; }, showBanner: () => {}, hidden: () => false });
    let slowReloads = 0;
    const p = slow.refreshNow();
    await vi.advanceTimersByTimeAsync(2100);
    await p;
    expect(slowReloads).toBe(1);
    const bad = createUpdater({ own: 'x', fetchHealth: async () => { throw new Error('offline'); }, inGame: () => true, busy: () => false, reload: () => { badReloads++; }, showBanner: () => {}, hidden: () => false });
    let badReloads = 0;
    await bad.refreshNow();
    expect(badReloads).toBe(1);
  });
  it('发现新版本时通知界面亮小红点（只通知一次）', async () => {
    let news = 0;
    let health = { version: 'v1', build: 'b1' };
    const u = createUpdater({ own: 'b1', fetchHealth: async () => health, inGame: () => true, busy: () => false, reload: () => {}, showBanner: () => {}, hidden: () => false, onNew: () => { news++; } });
    await u.check();
    expect(news).toBe(0);
    health = { version: 'v1', build: 'b2' };
    await u.check();
    await u.check();
    expect(news).toBe(1);
    expect(u.pending).toBe(true);
    u.stop();
  });
  it('只重载一次（多次查到新版本不会连环刷新）', async () => {
    const r = rig();
    await r.u.check();
    r.set({ build: '20261213090000' });
    await r.u.check();
    await r.u.check();
    expect(r.st.reloads).toBe(1);
  });
});

describe('/api/health 带资源构建号', () => {
  it.each(['http://127.0.0.1:8837', 'http://custom.test'])('本地预览 %s 不重启时，连续构建也能读到新版本', async origin => {
    vi.resetModules();
    vi.doMock('cloudflare:workers', () => ({ DurableObject: class {} }));
    const { default: worker } = await import('../src/server/worker');
    let build = '20261212130000';
    const env: any = { VERSION: 'dev', ASSETS: { fetch: async () => Response.json({ build }) } };
    const health = async () => (await worker.fetch(new Request(origin + '/api/health'), env)).json() as Promise<{build: string}>;
    expect((await health()).build).toBe(build);
    build = '20261212130001';
    expect((await health()).build).toBe(build);
  });
  it('从 ASSETS 读 version.json 的 build；读不到给 null，照样 200', async () => {
    vi.resetModules();
    vi.doMock('cloudflare:workers', () => ({ DurableObject: class {} }));
    (globalThis as any).WebSocketRequestResponsePair ??= class {};
    const { default: worker } = await import('../src/server/worker');
    let served = 0;
    const env: any = { VERSION: '20261212-3', SHARDS: '1', ASSETS: { fetch: async (r: Request) => { served++; return new URL(r.url).pathname === '/version.json' ? Response.json({ build: '20261212120000' }) : new Response('x', { status: 404 }); } } };
    const h: any = await (await worker.fetch(new Request('https://m.test/api/health'), env)).json();
    expect(h).toMatchObject({ ok: true, version: '20261212-3', build: '20261212120000' });
    await worker.fetch(new Request('https://m.test/api/health'), env);
    expect(served).toBe(1); // 同一个实例只读一次
    vi.resetModules();
    const { default: w2 } = await import('../src/server/worker');
    const res = await w2.fetch(new Request('https://m.test/api/health'), { VERSION: 'dev', ASSETS: { fetch: async () => { throw new Error('boom'); } } } as any);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).build).toBeNull();
  });
});

describe('自动更新别坑同桌（找虫 #1 #2）', () => {
  const seats = (others: boolean) => [{ bot: false, online: true }, others ? { bot: false, online: true } : { bot: true, online: true }, { bot: true, online: true }, null];
  const o = { watch: false, settleUntil: 0, now: 1000 };
  it('准备页：我是房主、还有别的真人在线 → 先不重载（重载会丢房主和口令解锁）', () => {
    expect(holdReload({ stage: 'lobby', me: 0, host: true, seats: seats(true) }, o)).toBe(true);
    expect(holdReload({ stage: 'lobby', me: 0, host: false, seats: seats(true) }, o)).toBe(false);
    expect(holdReload({ stage: 'lobby', me: 0, host: true, seats: seats(false) }, o)).toBe(false);
  });
  it('结算页：我还没点下一局、还有别的真人 → 先不重载；点了就能重载', () => {
    expect(holdReload({ stage: 'result', me: 0, ready: [false, true, true, true], seats: seats(true) }, o)).toBe(true);
    expect(holdReload({ stage: 'result', me: 0, ready: [true, true, true, true], seats: seats(true) }, o)).toBe(false);
    expect(holdReload({ stage: 'result', me: 0, ready: [false, true, true, true], seats: seats(false) }, o)).toBe(false);
  });
  it('牌局中、胡牌特效和结算页刚出来那几秒 → 不重载；观战和首页随便', () => {
    expect(holdReload({ stage: 'playing', me: 0, seats: seats(false) }, o)).toBe(true);
    expect(holdReload({ stage: 'result', me: 0, ready: [true], seats: seats(false) }, { ...o, settleUntil: 5000 })).toBe(true);
    expect(holdReload({ stage: 'lobby', me: -1, host: false, seats: seats(true) }, { ...o, watch: true })).toBe(false);
    expect(holdReload(undefined, o)).toBe(false);
  });
  it('更新器用 hold 决定重载、用 inGame 决定提示条：准备页房主不出提示条也不重载', async () => {
    let reloads = 0, banners = 0, news = 0;
    let hold = true;
    vi.useFakeTimers();
    const u = createUpdater({ own: 'b1', fetchHealth: async () => ({ version: 'v', build: 'b2' }), inGame: () => false, hold: () => hold, busy: () => false, reload: () => { reloads++; }, showBanner: () => { banners++; }, hidden: () => false, onNew: () => { news++; } });
    await u.check();
    expect([reloads, banners, news]).toEqual([0, 0, 1]);
    hold = false;
    await vi.advanceTimersByTimeAsync(4000);
    expect(reloads).toBe(1);
    u.stop();
    vi.useRealTimers();
  });
});

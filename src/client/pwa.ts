// 主屏幕应用自己更新（经验库 bugfix G10：主屏幕应用不会自己刷新）。
// 回到前台或每 5 分钟查一次 /api/health：构建号（资源版本）或 VERSION 变了就是新版本。
// 不在牌局中就静默重载；在牌局中顶部提示「有新版本，打完这局刷新」，这局打完再重载；正在打字时等打完。
import { lang } from './i18n';

export const PWA_TEXT = {
  zh: { upd: '有新版本，打完这局刷新', updNow: '现在刷新', refresh: '刷新', refreshNew: '刷新（有新版本）' },
  en: { upd: 'Update available. The game will refresh after this round.', updNow: 'Refresh now', refresh: 'Refresh', refreshNew: 'Refresh (new version)' },
};

export interface Health { version?: string; build?: string | null }
export interface UpdaterDeps {
  /** 页面里写的构建号（build.mjs 写进 window.BUILD） */
  own: string;
  fetchHealth(): Promise<Health>;
  /** 在牌局中：发现新版本时顶部出提示条 */
  inGame(): boolean;
  /** 现在重载会坑到别人（牌局中、房主在准备页、结算页还没点下一局）：先不重载，等这个变 false。不给就用 inGame */
  hold?(): boolean;
  busy(): boolean;
  reload(): void;
  showBanner(): void;
  /** 标签页在后台：不查（省电），回到前台再查 */
  hidden(): boolean;
  /** 发现新版本（还没重载）：刷新按钮亮小红点 */
  onNew?(): void;
}

export const CHECK_EVERY = 5 * 60_000;
const MIN_GAP = 10_000; // 回到前台连着切也只查一次
const WAIT_POLL = 3_000; // 有新版本但在打牌 / 打字：隔这么久看一眼能不能重载

export function createUpdater(d: UpdaterDeps) {
  let baseVersion: string | null = null;
  let pending = false;
  let done = false;
  let lastCheck = -Infinity;
  let timer: ReturnType<typeof setInterval> | null = null;
  let waiter: ReturnType<typeof setInterval> | null = null;
  let bannered = false;

  const tryReload = (): boolean => {
    if (done) return true;
    if ((d.hold ?? d.inGame)() || d.busy()) return false;
    done = true;
    if (waiter) { clearInterval(waiter); waiter = null; }
    try { d.reload(); } catch { /* 测试环境 */ }
    return true;
  };
  const isNew = (h: Health) => {
    if (h.build && d.own && h.build !== d.own) return true;
    if (h.version) {
      if (baseVersion === null) baseVersion = h.version;
      else if (h.version !== baseVersion) return true;
    }
    return false;
  };

  async function check(): Promise<boolean> {
    if (done) return true;
    lastCheck = Date.now();
    let h: Health;
    try { h = await d.fetchHealth(); } catch { return false; }
    if (!h || typeof h !== 'object' || !isNew(h)) return false;
    if (!pending) { pending = true; try { d.onNew?.(); } catch { /* 界面没好 */ } }
    if (tryReload()) return true;
    if (d.inGame() && !bannered) { bannered = true; d.showBanner(); }
    waiter ??= setInterval(tryReload, WAIT_POLL);
    return true;
  }
  return {
    check,
    get pending() { return pending; },
    /** 刷新按钮：先查一下版本（最多等 2 秒），然后不管有没有新版本都重载；在牌局中也刷，刷完照常重连回原座位 */
    async refreshNow(): Promise<void> {
      if (done) return;
      if (!pending) {
        let h: Health | null = null;
        try { h = await Promise.race([d.fetchHealth(), new Promise<null>((r) => setTimeout(() => r(null), 2000))]); } catch { h = null; }
        if (h && typeof h === 'object' && isNew(h)) pending = true;
      }
      done = true;
      if (waiter) { clearInterval(waiter); waiter = null; }
      try { d.reload(); } catch { /* 测试环境 */ }
    },
    start() {
      if (!d.hidden()) void check();
      timer ??= setInterval(() => { if (!d.hidden()) void check(); }, CHECK_EVERY);
    },
    stop() {
      if (timer) clearInterval(timer);
      if (waiter) clearInterval(waiter);
      timer = waiter = null;
    },
    onVisible() {
      if (d.hidden() || Date.now() - lastCheck < MIN_GAP) return;
      void check();
    },
  };
}

let updater: ReturnType<typeof createUpdater> | null = null;

/** 右上角的刷新按钮（首页、房间、牌桌都有；主屏幕应用没有浏览器的刷新键）。有新版本时带小红点 */
export function refreshBtn(): string {
  const T = PWA_TEXT[lang];
  const dot = !!updater?.pending;
  const label = dot ? T.refreshNew : T.refresh;
  return `<button class="ib refresh${dot ? ' has-new' : ''}" type="button" data-act="refresh" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V8H16"/></svg>${dot ? '<i class="rdot" aria-hidden="true"></i>' : ''}</button>`;
}
/** 竖屏手机牌桌顶栏放不下第 7 个按钮：刷新收进设置面板（CSS 只在竖屏显示），有新版本时齿轮亮红点 */
export function refreshSetting(): string {
  const T = PWA_TEXT[lang];
  const dot = !!updater?.pending;
  const label = dot ? T.refreshNew : T.refresh;
  return `<button type="button" class="btn ghost sm set-refresh" data-act="refresh" aria-label="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V8H16"/></svg><span>${label}</span>${dot ? '<i class="rdot" aria-hidden="true"></i>' : ''}</button>`;
}
export function refreshNow() { return updater ? updater.refreshNow() : (location.reload(), Promise.resolve()); }

/**
 * 现在静默重载会不会坑到同桌的真人（重载 = 断开再连上，服务器按掉线处理）：
 * - 牌局中：要等这局打完；
 * - 准备页我是房主、还有别的真人在线：一断开房主就交给别人，口令解锁也作废；
 * - 结算页我还没点下一局、还有别的真人在线：掉线算已准备，别人都点了新局就开了。
 * 观战、只有我一个真人、在首页：随便重载。
 */
export function holdReload(v: any, o: { watch: boolean; settleUntil: number; now: number }): boolean {
  if (!v) return false;
  if (v.stage === 'playing' || o.now < o.settleUntil) return true;
  if (o.watch || !(v.me >= 0)) return false;
  const others = (v.seats ?? []).some((x: any, i: number) => i !== v.me && x && !x.bot && x.online);
  if (!others) return false;
  if (v.stage === 'lobby') return !!v.host;
  if (v.stage === 'result') return !v.ready?.[v.me];
  return false;
}

/** 浏览器里接上：main.ts 开头调一次 */
export function initPwa(o: { inGame(): boolean; hold?(): boolean; onNew?(): void }) {
  const own = String((window as any).BUILD ?? '');
  const u = createUpdater({
    own,
    fetchHealth: async () => {
      const r = await fetch('/api/health', { cache: 'no-store' });
      if (!r.ok) throw new Error('health ' + r.status);
      return r.json();
    },
    inGame: o.inGame,
    hold: o.hold,
    busy: () => !!document.activeElement?.closest?.('input, textarea, select, [contenteditable="true"]'),
    reload: () => location.reload(),
    showBanner,
    hidden: () => document.visibilityState === 'hidden',
    onNew: () => { document.documentElement.classList.add('upd-new'); o.onNew?.(); },
  });
  updater = u;
  document.addEventListener('visibilitychange', () => u.onVisible());
  addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted) u.onVisible(); });
  addEventListener('focus', () => u.onVisible());
  u.start();
  (window as any).__mjUpdater = u; // 测试用
  return u;
}

function showBanner() {
  if (document.querySelector('.upd')) return;
  const T = PWA_TEXT[lang];
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'upd';
  b.setAttribute('role', 'status');
  b.title = T.updNow;
  b.textContent = T.upd;
  b.addEventListener('click', () => location.reload());
  document.body.appendChild(b);
}

// 隐藏的访问和游玩统计（老大 12-13）：页面上什么都不显示。服务器那头见 src/server/stats.ts。
// 一次会话：同一个标签页里，前后两次活动隔不到 30 分钟算同一次（自动更新刷新页面不算新会话）。
// 进来就发一拍，之后每 5 分钟一拍，页面关掉或切走时用 sendBeacon 补一拍（关掉的那拍带 end）。

type View = any;
export interface StatsDeps { view(): View; watch(): boolean; loggedIn(): boolean; /** 玩法标记：不给就按麻将的 16/13/无赖子算；斗地主给 ['ddz'] */ kinds?(): string[] }

const VID = 'mj-vid';
const SES = 'mj-ses';
const GAP = 30 * 60_000;
const BEAT = 5 * 60_000;
const TICK = 2_000;

interface Ses { s: string; st: number; t: number; on: number; pl: number; h: number; va: string[]; hk: string; pk?: string; who: boolean; sent: number }

const store = {
  get(k: string, ss = false): string | null { try { return (ss ? sessionStorage : localStorage).getItem(k); } catch { return null; } },
  set(k: string, v: string, ss = false) { try { (ss ? sessionStorage : localStorage).setItem(k, v); } catch { /* 无痕模式 */ } },
};
function rid(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function visitorId(): string {
  let v = store.get(VID);
  if (!v || !/^[A-Za-z0-9_-]{8,40}$/.test(v)) { v = rid(); store.set(VID, v); }
  return v;
}
/** 读这个标签页的会话；隔了 30 分钟以上（或者没有）就开新的 */
export function loadSession(now: number, raw: string | null): Ses {
  try {
    const s = raw ? JSON.parse(raw) as Ses : null;
    if (s && typeof s.s === 'string' && now - Number(s.t) < GAP && now >= Number(s.st)) return { ...s, va: Array.isArray(s.va) ? s.va : [] };
  } catch { /* 坏了就重开 */ }
  return { s: rid(), st: now, t: now, on: 0, pl: 0, h: 0, va: [], hk: '', who: false, sent: 0 };
}
export function deviceType(touchPoints: number, w: number, h: number): 'phone' | 'tablet' | 'desktop' {
  if (touchPoints <= 0) return 'desktop';
  return Math.min(w, h) < 600 ? 'phone' : 'tablet';
}
const standalone = () => { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } };

/**
 * 一拍：把这段时间记到会话上。dt 最多算 10 秒（后台标签页的计时器会被推迟，电脑睡一觉回来不能算成在线）。
 * 打了几局：我坐在桌上（不是观战）看着这局打过（没出结果时就在桌上），这局出了结果才记一局。
 * 中途顶替进来正好停在结算页、在结算页刷新，都不记。玩法记 16 / 13 张、无赖子。
 */
export function step(s: Ses, v: View, watch: boolean, visible: boolean, now: number): Ses {
  const dt = Math.min(10_000, Math.max(0, now - s.t));
  const n = { ...s, t: now };
  const seated = !!v && !watch && v.me >= 0;
  if (visible) {
    n.on += dt / 1000;
    if (seated && v.stage === 'playing' && v.game && v.game.phase !== 'over') n.pl += dt / 1000;
  }
  const r = v?.game?.result;
  const hand = v?.game ? `${v.code}:${v.handNo}` : '';
  if (seated && hand && !r && v.game.phase !== 'over') n.pk = hand;
  const key = r ? hand : '';
  if (seated && key && key !== s.hk && key === s.pk) {
    n.h = s.h + 1;
    n.hk = key;
    const kinds = deps?.kinds ? deps.kinds() : [v.tiles === 13 ? '13' : '16', ...(v.wilds === false ? ['nw'] : [])];
    n.va = [...new Set([...s.va, ...kinds])];
  }
  return n;
}

let ses: Ses | null = null;
let deps: StatsDeps | null = null;

function payload(s: Ses, end: boolean) {
  return JSON.stringify({
    v: visitorId(), s: s.s, st: s.st, on: Math.round(s.on), pl: Math.round(s.pl), h: s.h, va: s.va, sa: standalone(),
    dv: deviceType(navigator.maxTouchPoints || 0, screen.width, screen.height), who: !s.who && !!deps?.loggedIn(), end,
  });
}
function save() { if (ses) store.set(SES, JSON.stringify(ses), true); }
function tick() {
  if (!ses || !deps) return;
  ses = step(ses, deps.view(), deps.watch(), document.visibilityState === 'visible', Date.now());
  save();
}
/** 发一拍：平时用 fetch keepalive，页面要走时用 sendBeacon（text/plain，不触发预检） */
function send(end: boolean, beacon = false, wasVisible = false) {
  if (!ses || !deps) return;
  // 切走时页面已经是 hidden 了，上一拍到现在这一小段还算看着
  ses = step(ses, deps.view(), deps.watch(), wasVisible || document.visibilityState === 'visible', Date.now());
  const p = JSON.parse(payload(ses, end));
  if (beacon) p.bk = true;
  const body = JSON.stringify(p);
  ses.sent = Date.now();
  save();
  try {
    if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/visit', body);
    else void fetch('/api/visit', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } })
      // 账号一次会话只报一次：服务器收下了才不再带（被挡、出错下一拍再带）
      .then((r) => { if (r.status === 204 && p.who && ses) { ses.who = true; save(); } }).catch(() => {});
  } catch { /* 统计失败不影响打牌 */ }
}

export function initStats(d: StatsDeps) {
  if (deps) return;
  deps = d;
  ses = loadSession(Date.now(), store.get(SES, true));
  save();
  send(false); // 会话开始（刷新页面接着同一个会话，也再报一拍）
  setInterval(tick, TICK);
  setInterval(() => { if (document.visibilityState === 'visible') send(false); }, BEAT);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send(false, true, true);
    else if (ses) { ses.t = Date.now(); save(); } // 切回来：后台那段不算
  });
  addEventListener('pagehide', () => send(true, true));
  // 登录了：下一拍带上账号（不等 5 分钟）
  let wasIn = d.loggedIn();
  setInterval(() => { const now = d.loggedIn(); if (now && !wasIn && ses && !ses.who) send(false); wasIn = now; }, 5_000);
  (window as any).__mjStats = { get: () => ses, send, tick };
}

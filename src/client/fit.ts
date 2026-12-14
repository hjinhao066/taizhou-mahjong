// iPhone 主屏幕应用的两件事（老大 12-12「横屏顶部空出一条绿色」）：
// 1. 安全区：横屏左右各有刘海和圆角（iPhone 18 Pro 各 62pt），底部横条 20pt。牌桌尺寸要按扣掉安全区后的宽高算，
//    不然手牌最右一张、名牌最左边被切掉（模拟器实测，之前只按 innerWidth 算）。
// 2. 横着拿手机打开主屏幕图标时，iOS 按竖屏状态栏给网页让出顶部 62pt（iOS 27.2 模拟器复现：inner 874×340，screen 短边 402）。
//    12-13 起状态栏改成 black-translucent，再加 pwa.css 里「主屏幕应用的 html、body 至少 100vh」，新加的图标横竖都铺满整屏，
//    不再让出这一条（模拟器实测，见 /Users/jinhao/reports/mahjong-pwa-landscape-20261213/README.md）。
//    状态栏样式是添加图标那一刻存下的：没删掉重加的旧图标（black）仍会让出这一条，lostTop() 照旧检测、提示用户转一下。
let probe: HTMLElement | null = null;

/** 当前安全区（px）。用一个隐藏的 div 读 env(safe-area-inset-*)，每次布局都读，转屏后跟着变 */
export function safeInsets(): { t: number; r: number; b: number; l: number } {
  if (typeof document === 'undefined') return { t: 0, r: 0, b: 0, l: 0 };
  if (!probe || !probe.isConnected) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  const n = (v: string) => Math.max(0, parseFloat(v) || 0);
  return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
}

/** 主屏幕应用横屏时顶上被 iOS 让掉的高度（px）；没有就是 0。iPad 横屏状态栏本来就在（24pt），门槛 40 */
export function lostTop(env: { standalone?: boolean; innerWidth: number; innerHeight: number; screenW: number; screenH: number }): number {
  if (!env.standalone || env.innerWidth <= env.innerHeight) return 0;
  // 窗口得占满整屏宽才算（iPad 台前调度的小窗宽也大于高，但比整屏窄，不是 iOS 让出来的）
  if (Math.abs(env.innerWidth - Math.max(env.screenW, env.screenH)) > 2) return 0;
  const gap = Math.min(env.screenW, env.screenH) - env.innerHeight;
  return gap >= 40 ? Math.round(gap) : 0;
}

export function lostTopNow(): number {
  return lostTop({ standalone: (navigator as any).standalone === true, innerWidth, innerHeight, screenW: screen.width, screenH: screen.height });
}

let off = false;
/** 点了叉：这次打开不再提示（下次横着打开还会提示） */
export const dismissFit = () => { off = true; };
export const fitDismissed = () => off;

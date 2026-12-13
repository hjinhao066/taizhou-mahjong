// 轮到你了：自己出牌、能吃碰杠胡的那一刻给一个看得见、听得见的提示（老大 12-12：盯着手牌入神，没发现轮到自己）
// - 状态挂在 <html data-cue> 上，提示条是 body 下常驻的一个元素：牌桌整页重画还是以后改增量更新，提示都不跟着闪
// - 一次「进入」只响一次、跳一次（同一回合里聊天、表情、改窗口大小重画不会再响）
// - 别人回合什么都没有；关掉动画（prefers-reduced-motion）时只留静态高亮和文字
import * as audio from './audio';
import { t } from './i18n';

import { cueOf, type Cue } from './turncue-core';
export { cueOf };
const NONE: Cue = { kind: '', key: '', btns: false };

// ---------- 页面上的部分 ----------
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let cur: Cue = NONE;
let startAt = 0; // document.timeline 上的时间
let lastFired = ''; // 已经提示过的那次「进入」：中间夹一帧别的（比如补杠等抢杠）回来不再响
let bar: HTMLElement | null = null;
let flashTimer = 0;
let lastInput = 0;
const stats = { fired: 0, chimes: 0, vibes: 0 };

// 刚点过、按过（比如刚点了碰、刚杠完）：人就在看，不再响、不再震
for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });

function ensureBar(): HTMLElement {
  if (bar?.isConnected) return bar;
  bar = document.createElement('div');
  bar.id = 'turncue';
  bar.className = 'turncue';
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.hidden = true;
  bar.innerHTML = '<i class="tc-dot" aria-hidden="true"></i><span class="tc-tx"></span>';
  document.body.appendChild(bar);
  return bar;
}

/** 提示条贴在手牌正上方（手牌区每次重画位置可能变，所以每次同步都量一遍） */
function place() {
  const b = ensureBar();
  const hand = document.querySelector('.me .hand') as HTMLElement | null;
  const show = cur.kind === 'play' && !!hand;
  b.hidden = !show;
  if (!show) return;
  const tx = b.querySelector('.tc-tx')!;
  const want = t('turnCue');
  if (tx.textContent !== want) tx.textContent = want;
  const r = hand!.getBoundingClientRect();
  // 选中的牌会抬起 24%：提示条再往上让出这一截，不压住抬起的牌
  const tile = hand!.querySelector('.t') as HTMLElement | null;
  const lift = tile ? tile.getBoundingClientRect().height * 0.3 : 12;
  // 竖屏手牌上面还有一行名牌和亮牌：提示条放到那一行上面，不压名牌
  const row = document.querySelector('.me .row1') as HTMLElement | null;
  const plate = row?.querySelector('.plate') as HTMLElement | null;
  const top = row ? Math.min(r.top - lift, row.getBoundingClientRect().top, plate?.getBoundingClientRect().top ?? Infinity) : r.top - lift;
  b.style.left = `${Math.round(r.left + r.width / 2)}px`;
  b.style.top = `${Math.round(top - 4)}px`;
}

/** 跳一下：用单独的 translate 属性，和元素本来的 transform 叠加（竖屏操作条靠 transform 居中，不能顶掉） */
function hop(el: Element | null, ys: [number, string][], ms: number) {
  if (!el || reduce()) return;
  (el as HTMLElement).animate(ys.map(([offset, y]) => ({ offset, translate: `0 ${y}` })), { duration: ms, easing: 'cubic-bezier(.3,.7,.4,1)' });
}
/** 呼吸、光晕这些循环动画统一从提示开始那一刻算相位：重画出来的新元素接着呼吸，留下来的元素不跳 */
function alignLoops(t0: number) {
  for (const a of document.getAnimations()) {
    const name = (a as any).animationName as string | undefined;
    if (name && (name.startsWith('tc-') || name.startsWith('cl-')) && a.startTime !== t0) a.startTime = t0;
  }
}

function title(on: boolean) {
  if (on && !flashTimer) {
    let lit = true;
    document.title = t('turnCueTitle');
    flashTimer = window.setInterval(() => { lit = !lit; document.title = lit ? t('turnCueTitle') : t('title'); }, 1000);
  } else if (!on && flashTimer) {
    clearInterval(flashTimer);
    flashTimer = 0;
    document.title = t('title');
  }
}

document.addEventListener('visibilitychange', () => title(!!cur.kind && document.hidden));

/** 每次牌桌画完（或增量更新完）调一次 */
export function syncCue(view: any, watch: boolean, quiet = false) {
  const next = cueOf(view, watch);
  const entered = next.kind !== '' && next.key !== lastFired;
  if (next.kind !== cur.kind || entered) startAt = Number(document.timeline.currentTime ?? performance.now());
  cur = next;
  const root = document.documentElement;
  if (next.kind) root.dataset.cue = next.kind; else delete root.dataset.cue;
  place();
  if (next.kind) alignLoops(startAt);
  title(!!next.kind && document.hidden);
  if (!entered) return;
  lastFired = next.key;
  stats.fired++;
  // 读屏：每次进入重写一遍文字，活动区才会再念一次
  // 换一个新的文字节点（字不变）：活动区当作新增内容再念一次；不先清空，免得有一帧是空条
  if (next.kind === 'play') { const old = ensureBar().querySelector('.tc-tx')!; const n = document.createElement('span'); n.className = 'tc-tx'; n.textContent = t('turnCue'); old.replaceWith(n); }
  const busy = Date.now() - lastInput < ((window as any).__mjCueQuiet ?? 1200);
  if (next.kind === 'play') {
    hop(document.querySelector('.me .hand'), [[0, '0'], [0.35, '-8px'], [1, '0']], 520);
    hop(document.querySelector('.me .hand .t.drawn'), [[0, '0'], [0.4, '-22%'], [1, '0']], 620);
    if (!reduce()) ensureBar().animate([{ opacity: 0, transform: 'translate(-50%, -60%) scale(.8)' }, { opacity: 1, transform: 'translate(-50%, -100%) scale(1)' }], { duration: 260, easing: 'cubic-bezier(.3,.7,.4,1)' });
  }
  if (next.btns) hop(document.querySelector('.actions:not(.autobar)'), [[0, '0'], [0.3, '-12px'], [0.6, '0'], [0.8, '-4px'], [1, '0']], 620);
  if (busy || quiet) return; // quiet：马上要自动打出预打的牌，不用再叫人
  if (audio.chime(next.kind === 'claim' ? 2 : 1)) stats.chimes++;
  if (!document.hidden) {
    try {
      if (typeof navigator.vibrate === 'function' && navigator.vibrate(next.kind === 'claim' ? [25, 60, 25] : 30)) stats.vibes++;
    } catch { /* iOS 没有震动、或者还没点过页面：不管 */ }
  }
}

(window as any).__mjCue = () => ({ kind: cur.kind, key: cur.key, ...stats, flashing: !!flashTimer });

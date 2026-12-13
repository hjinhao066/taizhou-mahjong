// 首页主按钮（开始游戏 / Play now）旁边的两个描边按钮（老大 12-13）：切语言、看规则。麻将和斗地主首页共用。
// 语言按钮写「要切到的语言」：中文界面写 English，英文界面写「中文」（带 lang 属性，读屏按中文念）。顶栏原来的两个按钮保留不动。
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function homeSide(lng: 'zh' | 'en', icon: (n: string) => string, aria: { lang: string; rules: string }, rulesLabel: string): string {
  const to = lng === 'zh' ? { lang: 'en', label: 'English' } : { lang: 'zh', label: '中文' };
  return `<div class="side"><button type="button" class="btn side-b" data-act="homeLang" aria-label="${esc(aria.lang)}">${icon('globe')}<span lang="${to.lang}">${to.label}</span></button>`
    + `<button type="button" class="btn side-b" data-act="homeRules" aria-label="${esc(aria.rules)}">${icon('rule')}<span>${esc(rulesLabel)}</span></button></div>`;
}

// 首页「第一次玩？」卡片（老大 12-13：新人进来先看到新手教程和规则）。宽屏放在右边的场景图上，窄屏、竖屏收到开始游戏下面。
// 「开始教程」打开已有的 6 页图文教程（tutorial.ts），「看完整规则」打开规则面板。
import { WHITE_SUB_13 } from '../engine/config';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const TEXT = {
  zh: {
    title: '第一次玩？3 分钟学会台州麻将',
    steps: ['摸一张、打一张，凑齐 5 组加 1 对就胡', '上家打的牌能吃，谁打的都能碰、杠', '「得」是赖子，能顶替任何牌；白板是花，自动补牌', '牌点按胡数算，每有 1 番翻一倍；没胡的人之间也互算'],
    tut: '开始教程', rules: '看完整规则', sub13: '13 张版：白板不当花，有得时当本局得原来那张牌用',
  },
  en: {
    title: 'New here? Learn Taizhou Mahjong in 3 minutes',
    steps: ['Draw one, discard one. 5 sets + 1 pair wins', 'Chow from the player before you; Pung or Kong from anyone', 'The Wild stands in for any tile; White Dragons are flowers', 'Points start from Hu and double once per Fan; non-winners settle too'],
    tut: 'Start tutorial', rules: 'Full rules', sub13: "13-tile mode: White is not a flower; with Wilds it plays as the Wild's original tile",
  },
};

/** sub13：13 张版白板顶替规则上线了没有（引擎开关 WHITE_SUB_13）；上线了第 3 条后面补一句 */
export function howtoCard(lang: 'zh' | 'en', sub13 = WHITE_SUB_13): string {
  const T = TEXT[lang];
  return `<section class="howto" aria-labelledby="howto-t"><h2 id="howto-t">${esc(T.title)}</h2>
    <ol>${T.steps.map((s, i) => `<li><b aria-hidden="true">${i + 1}</b><span>${esc(s)}${sub13 && i === 2 ? `<span class="howto-note">${esc(T.sub13)}</span>` : ''}</span></li>`).join('')}</ol>
    <div class="howto-acts"><button type="button" class="btn ghost" data-act="tutOpen">${esc(T.tut)}</button><button type="button" class="btn link" data-act="rules">${esc(T.rules)}</button></div></section>`;
}

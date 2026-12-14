// 斗地主首页「第一次玩？」卡片 + 4 页图文「斗地主怎么玩」（老大 12-13）。数字和说法以 DDZ.md 第 1 节为准。
type L = 'zh' | 'en';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** 一排小牌：文件名同 design/ddz/cards（3–9 T J Q K A 2 + s h c d，bj/sj/back） */
const row = (fs: string[], label: string) => `<span class="hw-cards" role="img" aria-label="${esc(label)}">${fs.map((f) => `<img src="ddz/cards/${f}.svg" alt="">`).join('')}</span>`;

const TEXT = {
  zh: {
    title: '第一次玩？3 分钟学会斗地主',
    steps: ['叫分最高的当地主，一个人对两个农民', '跟上一家同样的牌型、比它大，或者「不要」', '炸弹压一切，王炸最大，每打一个倍数 ×2', '谁先出完谁那一方赢，地主赢拿两份'],
    four: '4 人局用两副牌：一个地主打三个农民，炸弹张数多的大，四张王最大。',
    open: '斗地主怎么玩', sheet: '斗地主怎么玩', prev: '上一页', next: '下一页', done: '知道了', page: '第 {n} 页，共 {m} 页',
  },
  en: {
    title: 'New here? Learn Dou Dizhu in 3 minutes',
    steps: ['The highest bidder is the Landlord, alone against two Farmers', 'Beat the last play with the same combo, or pass', 'A Bomb beats anything; the Rocket beats all; each doubles the stakes', 'First to empty their hand wins for their side'],
    four: '4 players use two decks: one Landlord against three Farmers; longer Bombs win, and all four Jokers beat everything.',
    open: 'How to play', sheet: 'How to play Dou Dizhu', prev: 'Previous', next: 'Next', done: 'Got it', page: 'Page {n} of {m}',
  },
};

interface Page { title: string; body: string }
export function howtoPages(lang: L): Page[] {
  const ic = (f: string, a: string) => `<img class="hw-ic" src="ddz/icons/${f}.svg" alt="${esc(a)}">`;
  const rank = row(['3s', '4h', '5c', '6d', '7s', '8h', '9c', 'Td', 'Js', 'Qh', 'Kc', 'Ad', '2s', 'sj', 'bj'], lang === 'zh' ? '3 最小，往上 4 到 K、A、2、小王，大王最大' : '3 is lowest, then up to K, A, 2, Little Joker; Big Joker is highest');
  const combos: [string, string[], string][] = lang === 'zh'
    ? [['单张', ['5h'], '5'], ['对子', ['5h', '5s'], '55'], ['三带一 / 三带二', ['5h', '5s', '5c', '8d'], '555 + 8'], ['顺子（5 张起，到 A）', ['3s', '4h', '5c', '6d', '7s'], '34567'], ['连对（3 对起）', ['3s', '3h', '4c', '4d', '5s', '5h'], '334455'], ['飞机（连着的三张）', ['3s', '3h', '3c', '4d', '4s', '4h'], '333444']]
    : [['Single', ['5h'], '5'], ['Pair', ['5h', '5s'], '55'], ['Trio + 1 / + pair', ['5h', '5s', '5c', '8d'], '555 + 8'], ['Straight (5+, up to A)', ['3s', '4h', '5c', '6d', '7s'], '34567'], ['Pair straight (3+ pairs)', ['3s', '3h', '4c', '4d', '5s', '5h'], '334455'], ['Airplane (trios in a row)', ['3s', '3h', '3c', '4d', '4s', '4h'], '333444']];
  const comboList = `<ul class="hw-combos">${combos.map(([n, fs, a]) => `<li><span>${esc(n)}</span>${row(fs, a)}</li>`).join('')}</ul>`;
  const bombs = `<div class="hw-eq">${row(['7s', '7h', '7c', '7d'], lang === 'zh' ? '炸弹 7777' : 'Bomb 7777')}${row(['sj', 'bj'], lang === 'zh' ? '王炸：小王加大王' : 'Rocket: both Jokers')}</div>`;
  if (lang === 'en') return [
    { title: 'Who is the Landlord', body: `<div class="hw-eq">${ic('landlord-lg', 'Landlord')}<span class="hw-vs">vs</span>${ic('farmer-lg', 'Farmer')}${ic('farmer-lg', 'Farmer')}</div>
      <p>Everyone gets 17 cards; 3 are set aside. Each player bids once: 1, 2 or 3 (higher than before), or passes. A bid of 3 ends it at once. The highest bidder becomes the <b>Landlord</b>, shows the 3 extra cards to everyone and takes them (20 in all).</p><p>The other two are <b>Farmers</b> and play as a team against the Landlord.</p>` },
    { title: 'Playing', body: `${rank}<p>The Landlord leads. The next player must play the <b>same combo, higher</b>, or pass. If both others pass, the last player leads anything.</p><p>Suits don't matter. The first to play all their cards wins for their side.</p>` },
    { title: 'Combos', body: comboList },
    { title: 'Bombs, the Rocket and scoring', body: `${bombs}<p>A <b>Bomb</b> (four of a kind) beats any other combo. The <b>Rocket</b> (both Jokers) beats everything. The multiplier starts at the bid, and every Bomb or Rocket played doubles it. A Spring (the Landlord wins before either Farmer plays a card) or a Reverse Spring (the Farmers win after the Landlord's first play) doubles it again.</p>
      <p>One share = base points × multiplier. Landlord wins: each Farmer pays one share. Landlord loses: the Landlord pays each Farmer one share.</p>` },
  ];
  return [
    { title: '谁当地主', body: `<div class="hw-eq">${ic('landlord-lg', '地主')}<span class="hw-vs">对</span>${ic('farmer-lg', '农民')}${ic('farmer-lg', '农民')}</div>
      <p>每人 17 张，留 3 张底牌。每人叫一次：1、2、3 分（要比前面高），也可以不叫；有人叫 3 分直接定。叫得最高的当<b>地主</b>，底牌亮给大家看，再拿进手里，一共 20 张。</p><p>另外两个人是<b>农民</b>，一伙对付地主。</p>` },
    { title: '怎么出牌', body: `${rank}<p>地主先出。下一家要出<b>同样牌型、更大</b>的牌，或者「不要」；另外两家都不要，最后出牌的人重新随便出。</p><p>不分花色。谁先出完，谁那一方赢。</p>` },
    { title: '能出哪些牌型', body: comboList },
    { title: '炸弹、王炸和算分', body: `${bombs}<p><b>炸弹</b>（四张一样）压所有别的牌型，<b>王炸</b>（大小王）最大。倍数从叫的分起，每打出一个炸弹或王炸 ×2；春天（地主出完，两个农民一张没出）或反春（农民先出完，地主只出过第一手）再 ×2。</p>
      <p>一份 = 底分 × 倍数。地主赢，两个农民各付地主 1 份；地主输，地主付每个农民 1 份。</p>` },
  ];
}

export function howtoCard(lang: L): string {
  const T = TEXT[lang];
  return `<section class="howto" aria-labelledby="howto-t"><h2 id="howto-t">${esc(T.title)}</h2>
    <ol>${T.steps.map((s, i) => `<li><b aria-hidden="true">${i + 1}</b><span>${esc(s)}</span></li>`).join('')}</ol>
    <p class="howto-four">${esc(T.four)}</p>
    <div class="howto-acts"><button type="button" class="btn ghost" data-act="howtoOpen">${esc(T.open)}</button></div></section>`;
}

export function howtoSheet(lang: L, page: number, closeBtn: string, icon: (k: string) => string): string {
  const T = TEXT[lang], P = howtoPages(lang), n = Math.max(0, Math.min(P.length - 1, page)), p = P[n];
  const nav = (k: 'prev' | 'next', dis: boolean) => `<button type="button" class="ib hw-nav" data-act="howtoGo" data-v="${k === 'prev' ? n - 1 : n + 1}" aria-label="${esc(T[k])}" title="${esc(T[k])}"${dis ? ' disabled' : ''}>${icon(k)}</button>`;
  const dots = `<span class="hw-dots" aria-label="${esc(T.page.replace('{n}', String(n + 1)).replace('{m}', String(P.length)))}">${P.map((_, i) => `<i${i === n ? ' class="on"' : ''}></i>`).join('')}</span>`;
  const last = n === P.length - 1;
  return `<div class="veil" data-act="closeOverlay"></div><div class="sheet howto-sheet" role="dialog" aria-modal="true" aria-label="${esc(T.sheet)}">
    <div class="sh-top"><b>${esc(p.title)}</b>${closeBtn}</div>
    <div class="hw-body" aria-live="polite">${p.body}</div>
    <div class="hw-foot">${nav('prev', n === 0)}${dots}${last ? `<button type="button" class="btn primary sm" data-act="closeOverlay">${esc(T.done)}</button>` : nav('next', false)}</div></div>`;
}
export const HOWTO_PAGES = 4;

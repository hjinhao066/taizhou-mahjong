// 新手教程：第一次进房间弹一下，6 页，一看就懂（规则细节见 RULES.md 和规则面板）。
// 牌的 kind：0–8 万，9–17 条，18–26 筒，27 东 28 南 29 西 30 北，31 中 32 发 33 白。

import { DEFAULT_RULES, WHITE_SUB_13, capOf, divOf } from '../engine/config';

// 算钱一句话按默认配置写（RULES.md 5.4：默认封顶 400、牌点 ÷ 10；方案 B 封顶 100、不除）
const CAP = capOf(DEFAULT_RULES), DIV = divOf(DEFAULT_RULES);

export interface TutPage { title: string; body: string }

/** row(kinds, wildAt) 画一排牌；wildAt 是要标「得」角标的位置 */
type Row = (kinds: number[], wildAt?: number[]) => string;

const M = (n: number) => n - 1; // 万
const S = (n: number) => 8 + n; // 条
const P = (n: number) => 17 + n; // 筒
const E = 27, SO = 28, RED = 31, GREEN = 32, WHITE = 33;

/** sub13：13 张版白板顶替规则（RULES.md v2 第 6 节）上线了没有，默认看引擎开关；13 张版的房间才用得上 */
export function tutorialPages(lang: 'zh' | 'en', row: Row, tiles: 13 | 16 = 16, wilds = true, sub13 = WHITE_SUB_13): TutPage[] {
  const nw = !wilds; // 无赖子版（RULES.md 7）
  const w13 = tiles === 13 && sub13; // 这桌白板不当花
  const sets = tiles === 13 ? 4 : 5, total = tiles + 1;
  const win = `<div class="tut-hand">${row([M(1), M(2), M(3)])}${row([P(5), P(5), P(5)])}${row([S(7), S(8), S(9)])}${row([E, E, E])}${tiles === 13 ? '' : row([RED, RED, RED])}${row([GREEN, GREEN])}</div>`;
  const wild = `<div class="tut-eq">${row([M(3), P(8), M(5)], [1])}<span class="tut-arrow">=</span>${row([M(3), M(4), M(5)])}</div>`;
  const flower = `<div class="tut-eq">${row([WHITE])}</div>`;
  const keep = `<div class="tut-eq">${row([E, E, E])}${row([RED, RED, RED])}${row([M(1), M(1), M(1)])}${row([M(9), M(9), M(9)])}</div>`;
  const claims = `<div class="tut-hand">${row([S(2), S(3), S(4)])}${row([P(6), P(6), P(6)])}${row([RED, RED, RED, RED])}</div>`;
  const score = `<div class="tut-hand">${row([M(2), M(2), M(2)])}${row([M(9), M(9), M(9)])}</div>`;
  if (lang === 'en') return [
    { title: 'How to win', body: `<p>Make <b>${sets} sets + 1 pair</b>. A set is a <b>run</b> (three in a row, same suit, like 1-2-3) or <b>three of a kind</b>.</p>
      <p>${tiles === 13 ? 'This table plays the 13-tile version. ' : ''}You start with ${tiles} tiles. If a draw or discard completes your hand, the game claims the win for you by default. Turn this off in Settings to choose <b>Win</b> or <b>Pass</b>.</p>${win}
      <p class="tut-note">The last two Green Dragons form the pair.</p>` },
    nw ? { title: 'No Wilds at this table', body: `<p>The host turned Wilds off: no tile is flipped, and <b>every tile stands only for itself</b>.</p>${row([M(3), M(4), M(5)])}
      <p class="tut-note">The scoring items tied to Wilds don't count here either.</p>` }
    : { title: 'The Wild (De)', body: `<p>At the start one tile is flipped. The other 3 copies of it become <b>Wild</b>: each one can stand in for <b>any tile</b>. This hand's Wild is shown at the top left.</p>${wild}
      <p class="tut-note">Say this hand's Wild is the 8 Dots: 3 + Wild + 5 Characters, and the Wild plays as the 4. Wilds can't be discarded (unless they're all you have left).</p>` },
    tiles === 13 ? (nw ? { title: 'White Dragon = ordinary honor', body: `<p>In the 13-tile no-Wilds version the <b>White Dragon</b> is an ordinary honor tile like Red and Green: three of them double your score, a pair adds 2 points.</p>${flower}` } : { title: "White Dragon = the Wild's tile", body: `<p>No flowers in the 13-tile version. The <b>White Dragon</b> always plays as the Wild's original tile (it is not a joker): if the Wild is 5C, every White is a 5C for runs, pungs, kongs and pairs.</p>${flower}<p class="tut-note">The small badge on a White shows which tile it plays as. If the Wild is White itself, the other Whites are Wilds.</p>` }) : { title: 'White Dragon = Flower', body: `<p>Draw a <b>White Dragon</b> and it is laid out automatically and replaced. Every flower adds points and doubles your score.</p>${flower}
      ${nw ? '' : '<p class="tut-note">If the Wild happens to be the White Dragon, the Red Dragon is the flower instead.</p>'}` },
    { title: 'Chow, Pung, Kong', body: `${claims}<ul><li><b>Chow</b>: take the tile the player on your left just discarded to make a run (number tiles only).</li>
      <li><b>Pung</b>: anyone's discard that makes three of a kind.</li><li><b>Kong</b>: four of a kind.</li></ul>
      <p>When you can claim, buttons appear. Tap <b>Pass</b> if you don't want it.</p>` },
    { title: 'Scoring', body: `${score}<p>A set of three 9s is worth twice as much as three 2s. Each double multiplies your points by two.</p>
      <ul><li><b>Points</b>: three of a kind is worth more with 1s, 9s, winds and dragons; concealed sets and kongs are worth even more.</li>
      <li><b>Doubles</b>: three of your own seat wind, three Red or Green Dragons, each flower, one suit only${nw ? '' : ', holding 3 Wilds'}…</li>
      <li>Players who didn't win still score their sets, and settle with each other too.</li>
      <li>${DIV === 1 ? `Points are paid as they are, capped at ${CAP}.` : `Money = points ÷ ${DIV}, capped at ${CAP} points (${Math.ceil(CAP / DIV)}).`} Between two non-Dealers it's half.</li></ul>` },
    { title: 'Quick tips', body: `${keep}<ul><li>Sitting East? Hold on to <b>East</b> tiles: a set of your own seat wind doubles your score. South holds South, and so on.</li>
      <li><b>Red</b> and <b>Green Dragon</b> sets double too.</li><li>Sets of <b>1s and 9s</b> score twice as much as 2–8.</li>
      ${nw ? '' : '<li>A <b>Wild</b> fills a gap. You can only discard it if all your tiles are Wild.</li>'}</ul>` },
  ];
  return [
    { title: '怎么赢', body: `<p>凑齐 <b>${sets} 组 + 1 对</b> 就胡。一组是<b>顺子</b>（同一花色连着三张，比如一二三万）或者<b>刻子</b>（三张一样）。</p>
      <p>${tiles === 13 ? '这桌是 13 张版：' : ''}起手 ${tiles} 张，自己摸到或别人打出的第 ${total} 张正好凑齐时，默认自动胡。想自己选「胡」或「过」，可以在设置里关闭自动胡。</p>${win}
      <p class="tut-note">最后两张发财是一对，叫「将」。</p>` },
    nw ? { title: '这桌没有得（无赖子）', body: `<p>房主选了无赖子：不翻得（赖子），<b>每张牌只当它自己用</b>。</p>${row([M(3), M(4), M(5)])}
      <p class="tut-note">跟得（赖子）有关的番和胡这桌也都不算。</p>` }
    : { title: '得 = 赖子（万能牌）', body: `<p>开局翻一张牌，跟它一样的另外 3 张就是「<b>得</b>」，也叫<b>赖子</b>：能当<b>任何一张牌</b>用。这局的得显示在左上角。</p>${wild}
      <p class="tut-note">比如这局的得是八筒：三万 + 得 + 五万，得就当四万用。得不能打出去（只剩得的时候除外）。</p>` },
    tiles === 13 ? (nw ? { title: '白板 = 普通字牌', body: `<p>13 张无赖子版里<b>白板</b>和红中、发财一样是普通字牌：碰出来翻一倍，做将加 2 胡。</p>${flower}` } : { title: '白板 = 得原来那张', body: `<p>13 张版没有花。<b>白板</b>固定当这局得（赖子）原来那张牌用，不是万能牌：得是五万，白板就是五万，能吃、碰、杠、做将。</p>${flower}<p class="tut-note">白板角上的小字就是它当的那张。得正好是白板时，剩下的白板都是得。</p>` }) : { title: '白板 = 花', body: `<p>摸到<b>白板</b>会自动亮出来、再补一张。每张白板都加分，还翻一倍。</p>${flower}
      ${nw ? '' : '<p class="tut-note">如果这局的得（赖子）正好是白板，就改成红中当花。</p>'}` },
    { title: '吃、碰、杠', body: `${claims}<ul><li><b>吃</b>：只能吃上家刚打的牌，凑成顺子（字牌不能吃）。</li>
      <li><b>碰</b>：谁打的都能碰，凑成三张一样。</li><li><b>杠</b>：四张一样。</li></ul>
      <p>能吃碰的时候会出按钮，不想要就点「过」。</p>` },
    { title: '怎么算分', body: `${score}<p>同样是碰，九万的胡数是二万的两倍。每多一番，总分再翻一倍。</p>
      <ul><li><b>胡数</b>：刻子里一九、风、中发比 2–8 多一倍；暗刻、杠更多。</li>
      <li><b>番（翻倍）</b>：自家门风的刻子、中发的刻子、每张花、清一色${nw ? '' : '、手里 3 张得（赖子）'}……</li>
      <li>没胡的人手里的刻子、杠也算分，彼此之间也要互算。</li>
      <li>${DIV === 1 ? `牌点直接当分，最多 ${CAP}` : `牌点 ÷ ${DIV} 就是钱，牌点最多 ${CAP}（${Math.ceil(CAP / DIV)}）`}；两个闲家之间减半。</li></ul>` },
    { title: '小窍门', body: `${keep}<ul><li>你是<b>东家</b>就把<b>东风</b>留一留，碰出来翻倍；南家留南风，以此类推。</li>
      <li><b>红中、发财</b>碰出来也翻倍。</li><li><b>一、九</b>的刻子比 2–8 的分高一倍。</li>
      ${nw ? '' : '<li><b>得（赖子）</b>能补缺牌，手里还有别的牌时不能打出。</li>'}</ul>` },
  ];
}

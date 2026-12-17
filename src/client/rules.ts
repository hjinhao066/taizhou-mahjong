// 「规则和算分」页：把 RULES.md 第 1–5 节写成表格。数值全部取自引擎配置，改配置这里跟着变。
import { DEFAULT_RULES, WHITE_SUB_13, capOf, divOf, rulesFor } from '../engine/config';
import { settle } from '../engine/settle';
import { roundPoints } from '../engine/score';
import { num } from '../engine/explain';
import { code, lang } from './i18n';
import { labelHtml } from './tilelabel';

const tile = (k: number) => `<span class="t lg"><img src="tiles/ink/${code(k)}.svg" alt="" draggable="false">${labelHtml(k)}</span>`;
const L = (zh: string, en: string) => (lang === 'zh' ? zh : en);
/** 行的第一格可以是 {id, name, how}：带锚点（结算页点番名跳过来，老大 12-12），名字下面一句大白话加小例子 */
type Cell = string | number | { id: string; name: string; how: string };
const cell = (c: Cell) => (typeof c === 'object' ? `<b class="rn">${c.name}</b><span class="rx">${c.how}</span>` : c);
const table = (head: string[], rows: Cell[][], cls = '') =>
  `<table class="rt${cls ? ' ' + cls : ''}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => {
    const id = typeof r[0] === 'object' ? ` id="rule-${r[0].id}"` : '';
    return `<tr${id}>${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table>`;
/** 规则里能跳过去的锚点（结算页的胡数、番数项按这些 id 跳） */
export const RULE_IDS = [
  'hu-pung', 'hu-cpung', 'hu-kong', 'hu-ckong', 'hu-pair-seat', 'hu-pair-dragon', 'hu-flower', 'hu-single', 'hu-closed', 'hu-edge', 'hu-selfdraw', 'hu-allpungs', 'hu-base',
  'fan-flower', 'fan-seatwind', 'fan-dragon', 'fan-pure', 'fan-mixed', 'fan-ping', 'fan-wilds0', 'fan-wilds2', 'fan-wilds3', 'fan-natural',
  'fan-kongbloom', 'fan-robkong', 'fan-lasttile', 'fan-bighook', 'fan-selfdrawwild', 'fan-fourwinds', 'loser-wild3', 'win-manguan',
] as const;
const N = (zh: string, en: string, id: string, hzh: string, hen: string) => ({ id, name: L(zh, en), how: L(hzh, hen) });

/** 英文图例：牌面汉字对英文（老大 12-13：万、筒、条、风、箭各举一张，标出得；箭牌带中文含义小注；风牌不带 wind） */
export function legendHTML(wilds = true): string {
  const en = lang === 'en';
  // [牌, 中文, 角标, 英文说明]
  const rows: [number, string, string, string][] = [
    [4, '万', '5C', 'Characters 1–9 (1C–9C)'], [22, '筒', '5D', 'Dots 1–9 (1D–9D)'], [13, '条', '5B', 'Bamboo 1–9 (1B–9B)'],
    [27, '东', 'E', 'East'], [28, '南', 'S', 'South'], [29, '西', 'W', 'West'], [30, '北', 'N', 'North'],
    [31, '中', 'Red', 'Red Dragon · 中 (zhōng) — center'], [32, '发', 'Grn', 'Green Dragon · 发 (fā) — fortune'], [33, '白', 'Wht', 'White Dragon · 白 (bái) — white · shown as a flower'],
  ];
  return `<div class="legend">${rows.map(([k, ch, key, word]) => `<div class="lg-row">${tile(k)}<b>${en ? key : ch}</b><span>${en ? word.replace(/\(([^)]*)\)/g, '<span class="nw">($1)</span>') : ''}</span></div>`).join('')}
    ${wilds ? `<div class="lg-row"><span class="t lg"><img src="tiles/ink/p5.svg" alt="" draggable="false">${labelHtml(22)}<i class="de"></i></span><b>${en ? 'Wild' : '得'}</b><span>${en ? 'Wild (De): the tile with the corner badge stands in for any tile; it cannot be discarded' : '角上有标记的是得（赖子）'}</span></div>` : ''}</div>`;
}

/** tiles：当前房间的牌数版本；不在房间里按默认 16 张说，第 6 节单独讲 13 张版 */
/** sub13：13 张版白板顶替规则（RULES.md v2 第 6 节）上线了没有，默认看引擎开关 */
export function rulesHTML(tiles: 13 | 16 = 16, wilds = true, sub13 = WHITE_SUB_13): string {
  const nw = !wilds; // 无赖子版（RULES.md 7）
  const R = rulesFor(tiles, DEFAULT_RULES, wilds); // 按这桌的张数、有没有得（13 张版白板不当花，RULES.md 6）
  const cap = capOf(R);
  const h = R.hu, f = R.fan;
  const t13 = tiles === 13;
  const w13 = t13 && sub13; // 这桌白板不当花
  const noFlower = t13 && (sub13 || nw); // 13 张版没有花（白板顶替得，或无赖子版白板是普通字牌）：番表、胡表不列「每张花」
  const sets = t13 ? 4 : 5, total = tiles + 1;
  const s1 = L(
    `<p>136 张：万、条、筒 1–9 各 4 张，东南西北、中发白各 4 张。没有季节花。</p>
     ${t13 ? (nw ? '<p><b>白板是普通字牌</b>（13 张无赖子版）：和红中、发财一样，刻、杠 1 番，将 2 胡。没有花。</p>' : '<p><b>白板顶替得（赖子）原来那张牌</b>（13 张版）：白板不当花、不亮出，没有花牌，也没有满贯。白板固定当作这局得（赖子）原来那张牌（不是万能牌）：得（赖子）是五万，4 张白板就都当五万用，能组顺子、碰、杠、做将，胡数番数按五万算。手牌清一色但白板做了将、刻、杠，只算混一色；白板在顺子里照算清一色。翻出的得（赖子）正好是白板时，剩下 3 张白板就是得（赖子），这局没有顶替。</p>') : `<p><b>白板是花</b>：抓到就亮出，从牌墙尾补一张；每张 ${h.flower} 胡、${f.flower} 番。</p>`}
     ${nw ? '<p><b>这桌是无赖子版</b>：不翻得（赖子），每张牌只当它自己用；' + (t13 ? '白板是普通字牌。' : '白板固定当花，红中是普通牌。') + '</p>' : '<p><b>得（赖子）</b>（也叫财神）：发完牌从牌墙尾翻一张，同牌面的另外 3 张都是得（赖子），能顶替任何牌凑胡。<b>得（赖子）不能打出</b>，只有能打的牌全是得（赖子）时才能打，打出的得（赖子）别人不能吃碰杠胡。' + (t13 ? '' : '翻出的是白板时，剩下的白板是得（赖子），改由红中当花。') + '</p>'}`,
    `<p>136 tiles: Characters, Bamboo and Dots 1–9, four of each; East, South, West, North, Red, Green and White, four of each. No season or plant flowers.</p>
     ${t13 ? (nw ? '<p><b>White is an ordinary honor tile</b> (13 tiles, no Wilds): like Red and Green, a pung or kong is 1 Fan and a pair is 2 Hu. No flowers.</p>' : `<p><b>White plays as the Wild's original tile</b> (13 tiles): White is not a flower and is never laid out, so there are no flowers and no four-flower win. Every White is fixed as the tile that was flipped for the Wild (it is not a joker): if the Wild is 5C, all four Whites are 5C for runs, pungs, kongs and pairs, and score as 5C. A one-suit hand where a White sits in a pair, pung or kong is only a half flush; a White inside a run still counts as a full flush. If White itself is flipped, the other three Whites are the Wilds and nothing substitutes.</p>`) : `<p><b>White is the flower.</b> Reveal it when you get it and draw a replacement from the tail of the wall. Each flower is worth ${h.flower} Hu points and ${f.flower} Fan.</p>`}
     ${nw ? '<p><b>This table plays without Wilds.</b> No Wild is flipped and every tile stands only for itself; ' + (t13 ? 'White is an ordinary honor tile.' : 'White is always the flower and Red is an ordinary tile.') + '</p>' : `<p><b>Wild (De)</b>: after dealing, one tile is flipped from the tail. The other three tiles of that face are Wilds and can stand in for any tile. <b>Wilds cannot be discarded</b> unless every tile you could discard is a Wild; a discarded Wild cannot be claimed. ${t13 ? '' : 'If White is flipped, the remaining Whites are Wilds and Red becomes the flower.'}</p>`}`);
  const s2 = L(
    `<p>东家是庄家（Dealer），出牌顺序东 → 南 → 西 → 北。每局重新洗牌。</p>
     <p><b>掷骰开牌</b>：庄家掷两颗骰子得 N，从庄家数起数到第 N 家；那家再掷得 S，在他门前从右数 N + S 墩开口。${t13 ? '每人每次抓 4 张，抓 3 轮共 12 张；庄家再「跳牌」隔一墩拿上面那张、再拿下一墩上面那张，另外三家各拿 1 张：庄家 14 张，其他人 13 张。' : '每人每次抓 4 张，抓 4 轮共 16 张；庄家再隔一墩「跳牌」抓 1 张凑 17 张。'}${nw ? '无赖子局不翻得（赖子），' : '然后从牌墙尾翻得（赖子），'}按东南西北的顺序补花，庄家先出牌。</p>
     <p>庄家胡就连庄；闲家胡或流局，下一家做庄。</p>`,
    `<p>East is the Dealer (Zhuangjia); everyone else is a Non-dealer (Xianjia). Play goes East → South → West → North. The tiles are shuffled before each round.</p>
     <p><b>Opening the wall.</b> The Dealer rolls two dice for N and counts N seats starting from the Dealer. That player rolls again for S and the wall opens N + S stacks from the right of their wall. ${t13 ? 'Everyone takes 4 tiles at a time for 3 rounds (12 tiles); the Dealer then jumps one stack and takes 2 tiles (the top of that stack and the top of the next), and the other three take 1 each: 14 for the Dealer, 13 for everyone else.' : 'Everyone takes 4 tiles at a time for 4 rounds (16 tiles); the Dealer then jumps one stack and takes a 17th tile.'} ${nw ? 'No Wild is flipped; ' : 'The Wild is flipped from the tail, '}flowers are replaced in East, South, West, North order, and the Dealer discards first.</p>
     <p>If the Dealer wins, they deal again. If a Non-dealer wins or the round ends in a draw, the next seat deals.</p>`);
  const s3 = L(
    `<ul><li><b>吃</b>：只能吃上家打的万条筒，组成顺子；刚吃进的那种牌这一轮不能打。</li>
     <li><b>碰</b>：任何人打的都能碰；放过一次碰，到自己下次摸牌前不能再碰同一张。</li>
     <li><b>杠</b>：明杠、暗杠、补杠，杠完从牌墙尾补一张。别人补杠的牌正好能胡，可以<b>抢杠胡</b>；暗杠不能抢。</li>
     <li><b>同时要</b>：胡 &gt; 杠、碰 &gt; 吃；几家都能胡，按出牌人的下家、对家、上家，第一个胡。</li>
     <li><b>过胡不胡</b>：放过一次胡，到自己下次摸牌前不能再胡。</li></ul>`,
    `<ul><li><b>Chow (chī)</b>: only from the player on your left, only numbered tiles in a run. You cannot discard the tile you just chowed on the same turn.</li>
     <li><b>Pung (pèng)</b>: from anyone. If you pass on a Pung, you cannot Pung that tile again until your next draw.</li>
     <li><b>Kong (gàng)</b>: exposed, concealed, or added to a Pung. Draw a replacement from the tail. If someone adds a kong with the tile you need, you can win by <b>robbing the kong</b>; concealed kongs cannot be robbed.</li>
     <li><b>Priority</b>: Win &gt; Kong, Pung &gt; Chow. If several players can win, the first in turn order after the discarder wins.</li>
     <li>If you pass on a win, you cannot win until your next draw.</li></ul>`);
  const s4 = L(
    `<p><b>胡</b>：${sets} 组（顺子、刻子或杠）加 1 对将，胡的时候 ${total} 张${nw ? '' : '；得（赖子）能顶任何牌'}。点炮胡、自摸都算。没有七对、十三幺。</p>
     <p><span id="rule-win-manguan"><b>满贯</b>：亮出 4 张花直接胡，按封顶算。</span><b>流局</b>：牌墙剩 ${R.reserveTiles} 张还没人胡，这局不算分。</p>`,
    `<p><b>Win (Hu)</b>: ${sets} sets (runs, pungs or kongs) plus 1 pair, ${total} tiles in total.${nw ? '' : ' Wilds can stand in for any tile.'} You can win on a discard (the discarder made a Deal-in, or Dianpao) or by Self-draw (Zimo). No seven pairs or thirteen orphans.</p>
     <p><span id="rule-win-manguan"><b>Four flowers</b>: revealing 4 flowers wins immediately at the cap.</span> <b>Draw</b>: if nobody wins before ${R.reserveTiles} tiles remain, the hand scores nothing.</p>`);
  const huRows: Cell[][] = [
    [N('明刻（碰）', 'Exposed pung', 'hu-pung', '碰来的三张一样；点炮胡时胡的那张凑成的刻子也算明刻。例：碰五条。', 'Three of a kind you claimed with Pung; a pung completed by the winning discard also counts. E.g. you pung 5B.'), h.pungSimple, h.pungHonor],
    [N('暗刻', 'Concealed pung', 'hu-cpung', '自己摸齐、没亮出来的三张一样。例：手里三张九万。', 'Three of a kind you drew yourself and kept hidden. E.g. three 9C in your hand.'), h.concealedPungSimple, h.concealedPungHonor],
    [N('明杠、补杠', 'Exposed or added kong', 'hu-kong', '四张一样，其中一张是别人打的，或碰了以后自己摸到第四张补上。', 'Four of a kind using someone else\'s discard, or a pung you later topped up with the fourth tile.'), h.exposedKongSimple, h.exposedKongHonor],
    [N('暗杠', 'Concealed kong', 'hu-ckong', '四张一样全是自己摸的。例：暗杠二万。', 'Four of a kind, all drawn by yourself. E.g. a concealed kong of 2C.'), h.concealedKongSimple, h.concealedKongHonor],
  ];
  const huExtra: Cell[][] = [
    [N('自家门风的将', 'Pair of your seat wind', 'hu-pair-seat', '将是自己座位的风。例：南家拿一对南风做将。', 'Your pair is your own seat wind. E.g. South holds a pair of South.'), h.pairSeatWind],
    [N(t13 && nw ? '中、发、白的将' : '中、发的将', t13 && nw ? 'Pair of Red, Green or White' : 'Pair of Red or Green', 'hu-pair-dragon', '将是一对红中或一对发财。', 'Your pair is two Red or two Green.'), h.pairDragon],
    ...(noFlower ? [] : [[N('每张花', 'Each flower', 'hu-flower', `白板（花）抓到就亮出来。例：亮了 2 张 = ${2 * h.flower} 胡。`, `Every White (flower) you revealed. E.g. 2 flowers = ${2 * h.flower} Hu.`), h.flower]]),
    [N('单吊', 'Single wait (pair)', 'hu-single', '只差将牌的一张就胡。例：手里单张七条，胡七条。', 'You were waiting on one tile to make your pair. E.g. holding one 7B, you win on 7B.'), h.singleWait],
    [N('嵌档（胡顺子中间张）', 'Middle wait', 'hu-closed', '胡的是顺子中间那张。例：手里 4、6 万，胡 5 万。', 'You won on the middle tile of a run. E.g. holding 4C and 6C, you win on 5C.'), h.closedWait],
    [N('靠柄（12 胡 3、89 胡 7）', 'Edge wait (12 for 3, 89 for 7)', 'hu-edge', '手里 1、2 胡 3，或 8、9 胡 7。', 'Holding 1 and 2 you win on 3, or holding 8 and 9 you win on 7.'), h.edgeWait],
    [N('自摸', 'Self-draw', 'hu-selfdraw', '胡的那张是自己摸到的，不是别人打的。', 'You drew the winning tile yourself instead of taking a discard.'), h.selfDraw],
    [N('碰碰胡', 'All pungs', 'hu-allpungs', '除了将，全是刻子或杠，一副顺子都没有。胡家加胡，不加番。', 'Apart from the pair, every set is a pung or kong; no runs at all. It adds Hu points, not Fan.'), h.allPungs],
    [N('底胡（只有胡家）', 'Base (winner only)', 'hu-base', '胡了就有，未胡家没有。', 'Every winner gets it; the other players do not.'), R.baseHu],
  ];
  const w = f.wildCount;
  const fanRows: Cell[][] = [
    ...(noFlower ? [] : [[N('每张花', 'Each flower', 'fan-flower', `每亮一张白板（花）加 1 番。例：亮了 2 张 = ${2 * f.flower} 番，牌点乘 ${2 ** (2 * f.flower)}。`, `Each revealed White (flower) adds a Fan. E.g. 2 flowers = ${2 * f.flower} Fan, points × ${2 ** (2 * f.flower)}.`), f.flower]]),
    [N('自家门风的刻、杠', 'Pung or kong of your seat wind', 'fan-seatwind', '自己座位的风凑成刻子或杠（东家是东风，南家是南风）；别家的风不算番。例：南家碰南风加 1 番，碰东风不加。', 'Three or four of your own seat wind (East seat: East). Other winds give no Fan. E.g. South pungs South: +1 Fan; pungs East: nothing.'), f.seatWindPung],
    [N(t13 && nw ? '中、发、白的刻、杠' : '中、发的刻、杠', t13 && nw ? 'Pung or kong of Red, Green or White' : 'Pung or kong of Red or Green', 'fan-dragon', '红中或发财凑成刻子或杠。例：碰发财加 1 番。', 'Three or four Red or Green. E.g. a pung of Green: +1 Fan.'), f.dragonPung],
    [N('清一色', 'Full flush (one suit only)', 'fan-pure', '整手牌只有一种花色（万、条、筒里的一种），一张字牌都没有。例：吃碰的和手里的全是条子。' + (t13 && !nw ? '13 张版：白板做了将、刻、杠只算混一色，白板在顺子里照算清一色。' : ''), 'Every tile, exposed or hidden, is from one suit and there are no honors. E.g. all Bamboo.' + (t13 && !nw ? ' 13 tiles: a White in a pair, pung or kong makes it only a half flush; a White inside a run still counts.' : '')), f.pureSuit],
    [N('混一色', 'Half flush (one suit plus honors)', 'fan-mixed', `整手牌只有一种花色（万、条、筒里的一种），再加上东南西北中发这类字牌，${f.mixedSuit} 番；完全没有字牌就是清一色，${f.pureSuit} 番。例：全是条子，外加一副南风刻。`, `Every numbered tile is from one suit, plus honors (winds, Red, Green): ${f.mixedSuit} Fan. With no honors at all it is a full flush, ${f.pureSuit} Fan. E.g. all Bamboo plus a pung of South.`), f.mixedSuit],
    [N('平胡（除将全是顺子，不是单吊、嵌档、靠柄）', 'All chows (open wait only)', 'fan-ping', '除了将全是顺子，胡的又是两头听。例：手里 4、5 万，胡 3 万或 6 万。', 'Every set except the pair is a run, and you won on a two-sided wait. E.g. holding 4C 5C, you win on 3C or 6C.'), f.pingHu],
    ...(nw ? (R.noWildsFan ? [[N('无得（赖子）', 'No Wilds', 'fan-wilds0', '这桌不翻得（赖子），每把都算。', 'This table has no Wilds, so every win gets it.'), R.noWildsFan]] : []) : [
      [N('手里一张得（赖子）都没有', 'No Wilds in hand', 'fan-wilds0', '胡牌时手里一张得（赖子）都没有。例：这局得（赖子）是五筒，你手里一张五筒都没有。', 'You win holding no Wild at all. E.g. the Wild is 5D and you hold no 5D.'), w[0]],
      [N('手里 2 张得（赖子）', '2 Wilds in hand', 'fan-wilds2', '胡牌时手里正好 2 张得（赖子）。', 'You win holding exactly 2 Wilds.'), w[2]],
      [N('手里 3 张得（赖子）', '3 Wilds in hand', 'fan-wilds3', '胡牌时手里 3 张得（赖子）。', 'You win holding 3 Wilds.'), w[3]],
      [N('得（赖子）还原（每张）', 'Wild used as itself (each)', 'fan-natural', '得（赖子）正好当它本来那张牌用。例：得（赖子）是五筒，就放在 4、5、6 筒里当五筒。', 'A Wild standing for its own face. E.g. the Wild is 5D and it sits in a 4D 5D 6D run as 5D.'), f.wildNatural],
    ]),
    [N('杠上开花', 'Win on kong replacement', 'fan-kongbloom', '杠了以后从牌墙尾补的那张正好自摸胡（补白板摸到的不算）。', 'After a kong, the replacement tile from the tail completes your hand (not a replacement for a flower).'), f.kongBloom],
    [N('抢杠胡', 'Robbing the kong', 'fan-robkong', '别人补杠的那张正好是你要胡的，抢过来胡。', 'Someone adds a fourth tile to a pung and it is the tile you need; you take it and win.'), f.robKong],
    [N('海底捞月（最后一张自摸）', 'Self-draw on the last tile', 'fan-lasttile', '流局前能摸的最后一张，自己摸到胡。', 'You self-draw the very last tile before the round would end in a draw.'), f.lastTile],
    [N('大吊车（只剩 1 张单钓）', 'Big hook (one tile left in hand)', 'fan-bighook', '其他牌全吃碰杠亮在桌上，手里只剩 1 张，单钓胡。', 'Everything else is exposed as melds; you win on your one remaining tile.'), f.bigHook],
    ...(nw ? [] : [[N('自摸得（赖子）', 'Self-drawn Wild', 'fan-selfdrawwild', '自己摸到一张得（赖子），正好胡。', 'The tile you draw to win is a Wild.'), f.selfDrawWild]]),
    [N('四风会齐', 'Four winds', 'fan-fourwinds', '胡的手里东南西北四种风都有（可以用得（赖子）顶），直接封顶。', 'Your winning hand holds all four winds (Wilds may fill in); it goes straight to the cap.'), `${f.fourWinds} (${L('封顶', 'cap')})`],
  ];
  // RULES.md 5.4：钱 = 牌点 ÷ pointDivisor × w，默认 pointDivisor = 10；方案 B（pointDivisor = 1，牌点直接当分）写成「× 1」「× ½」
  const d = divOf(R), capMoney = Math.ceil(cap / d);
  const op = (n: number) => (n === 1 ? '× 1' : n === 2 ? '× ½' : `÷ ${n}`);
  const calc = (expr: string, base: number, n: number) => { const e = base / n, c = Math.ceil(e); return `${expr} ${op(n)} = ${e === c ? num(e) : `${num(e)} → ${c}`}`; };
  // 例子（RULES.md 5.4 例 1）的牌点和钱直接用引擎算，跟实际结算一样：默认封顶 400 时庄家 128 → 130，方案 B 封顶 100 时是劣子
  const exD = roundPoints(128, R);
  const ex = settle([exD.points, 10, 40, 0], 0, 0, R), exPay = (f: number, t: number) => ex.transfers.find((x) => x.from === f && x.to === t)?.money ?? 0;
  const sgn = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n);
  const s5 = `
    <h3>${L('5.1 胡数（相加）', '5.1 Hu points (added)')}</h3>
    ${table([L('项目', 'Item'), L('2–8 数牌', 'Tiles 2–8'), L('一九、风、中发', '1, 9, winds, dragons')], huRows)}
    ${table([L('项目', 'Item'), L('胡数', 'Hu points')], huExtra)}
    ${nw ? '' : `<p class="note">${L('除了吃碰杠出去的牌和亮出的花，上面每一项都能用得（赖子）凑。', 'Wilds can fill any item above except melds already exposed and flowers.')}</p>`}
    <h3>${L('5.2 番数（每 1 番乘 2）', '5.2 Fan (each Fan doubles)')}</h3>
    ${table([L('项目', 'Item'), L('番', 'Fan')], fanRows)}
    <h3>${L('5.3 牌点', '5.3 Points')}</h3>
    <ul><li>${L(`胡家：牌点 = 胡数（含底胡 ${R.baseHu}）× 2^番数`, `Winner: points = Hu points (including the base ${R.baseHu}) × 2^Fan`)}</li>
    <li>${L('未胡家：牌点 = 胡数 × 2^番数，只算刻、杠、将和花；番只算花、门风刻杠、中发刻杠。', 'Other players: points = Hu points × 2^Fan, counting only pungs, kongs, pairs and flowers; Fan only from flowers, seat-wind sets and dragon sets.')}</li>
    ${nw ? '' : `<li id="rule-loser-wild3">${L(`未胡家手里有 3 张及以上得（赖子）：另加 ${R.loserWild3.hu} 胡、${R.loserWild3.fan} 番。例：手里只有 3 张得（赖子），${R.loserWild3.hu} × 2<sup>${R.loserWild3.fan}</sup> = ${R.loserWild3.hu * 2 ** R.loserWild3.fan}，进位记 ${Math.ceil(R.loserWild3.hu * 2 ** R.loserWild3.fan / R.roundTo) * R.roundTo}。`, `A non-winner holding 3 or more Wilds adds ${R.loserWild3.hu} Hu and ${R.loserWild3.fan} Fan. E.g. only 3 Wilds: ${R.loserWild3.hu} × 2<sup>${R.loserWild3.fan}</sup> = ${R.loserWild3.hu * 2 ** R.loserWild3.fan}, rounded up to ${Math.ceil(R.loserWild3.hu * 2 ** R.loserWild3.fan / R.roundTo) * R.roundTo}.`)}</li>`}
    <li>${L(`不是整 ${R.roundTo} 就往上进位：132 记 140。`, `Round up to the next ${R.roundTo}: 132 becomes 140.`)}</li>
    <li>${L(`封顶（劣子）：进位后到 ${cap} 及以上按 ${cap} 算，所以原始 ${cap - R.roundTo + 1}～${cap - 1} 进位成 ${cap}，也算劣子。`, `Cap (Liezi): if the rounded points reach ${cap} or more, they count as ${cap}, so ${cap - R.roundTo + 1}–${cap - 1} rounds up to ${cap} and is capped too.`)}</li></ul>
    <h3>${L('5.4 结算', '5.4 Payment')}</h3>
    <ul><li>${d === 1
      ? L('牌点直接当分：钱 = 牌点 × w。两家里有庄家 w = 1，付全额；两家都是闲家 w = ½，付一半。', 'Points are paid as they are: money = points × w. w = 1 (full) if either player is the Dealer, ½ (half) between two Non-dealers.')
      : L(`钱 = 牌点 ÷ ${d} × w，有小数往上进位。两家里有庄家 w = 1；两家都是闲家 w = ½。`, `Money = points ÷ ${d} × w, rounded up. w = 1 if either player is the Dealer, ½ between two Non-dealers.`)}</li>
    <li>${L('每个未胡家付胡家「胡家牌点 × w」。', "Each other player pays the winner the winner's points × w.")}</li>
    <li>${L('未胡家之间两两比牌点，少的付差额 × w 给多的。', 'Each pair of other players compares points; the lower pays the difference × w.')}</li>
    <li>${L(`劣子不减半：胡家是劣子，每家付 ${capMoney}；未胡家是劣子，其他非劣子的未胡家各付他 ${capMoney}；两个劣子互不付。`, `The cap is never halved: a capped winner gets ${capMoney} from everyone; a capped other player gets ${capMoney} from each uncapped other player; two capped players pay each other nothing.`)}</li></ul>
    <h3>${L('例：庄家自摸', 'Example: the Dealer self-draws')}</h3>
    <p>${exD.liezi
      ? L(`庄家 32 胡 2 番 = 128，到 ${cap} 封顶（劣子）记 ${cap}；南 10、西 40、北 0。`, `Dealer 32 Hu × 2² = 128, capped (Liezi) at ${cap}; South 10, West 40, North 0.`)
      : L(`庄家 32 胡 2 番 = 128 → ${exD.points}；南 10、西 40、北 0。`, `Dealer 32 Hu × 2² = 128 → ${exD.points}; South 10, West 40, North 0.`)}</p>
    ${table([L('谁付谁', 'Who pays whom'), L('怎么算', 'How'), L('钱', 'Money')], [
      [L('南、西、北 → 庄家', 'South, West, North → Dealer'), !exD.liezi ? calc(`${exD.points}`, exD.points, d) : d === 1 ? L(`劣子 ${cap}，不减半`, `Cap ${cap}, never halved`) : L(`${cap} ÷ ${d}（劣子不减半）`, `${cap} ÷ ${d} (cap, never halved)`), L(`各 ${exPay(1, 0)}`, `${exPay(1, 0)} each`)],
      [L('南 → 西', 'South → West'), calc('(40 − 10)', 30, 2 * d), exPay(1, 2)],
      [L('北 → 西', 'North → West'), calc('40', 40, 2 * d), exPay(3, 2)],
      [L('北 → 南', 'North → South'), calc('10', 10, 2 * d), exPay(3, 1)],
    ], 'rt-pay')}
    <p>${L(`净输赢：庄 ${sgn(ex.money[0])}，南 ${sgn(ex.money[1])}，西 ${sgn(ex.money[2])}，北 ${sgn(ex.money[3])}。`, `Net: Dealer ${sgn(ex.money[0])}, South ${sgn(ex.money[1])}, West ${sgn(ex.money[2])}, North ${sgn(ex.money[3])}.`)}</p>
    ${R.rengDanStep ? `<h3>${L('5.6 连庄和扔弹', '5.6 Dealer streak and streak bonus')}</h3>
    <ul><li>${L('庄家胡了接着坐庄，叫连庄；闲家胡了或者流局，庄家下庄，连庄数清零。', 'If the Dealer wins, they stay Dealer (a streak). If anyone else wins or the round ends in a draw, the deal passes on and the streak resets.')}</li>
    <li>${L(`扔弹 = ${R.rengDanStep} × 连庄数：这一把每家付给胡家的钱都另加扔弹（封顶的 ${capMoney} 也加），未胡家之间互算不加。`, `Streak bonus = ${R.rengDanStep} × streak. This round, everyone pays the winner the bonus on top (even the capped ${capMoney}); payments between the other players are unchanged.`)}</li>
    <li>${L(`例：庄家连庄 3 把，第 4 把扔弹 ${R.rengDanStep * 3}。南家胡：庄家付全额 + ${R.rengDanStep * 3}，西、北各付半额 + ${R.rengDanStep * 3}。`, `Example: after three dealer wins in a row the bonus is ${R.rengDanStep * 3}. If South wins, the Dealer pays the full amount + ${R.rengDanStep * 3}; West and North each pay half + ${R.rengDanStep * 3}.`)}</li></ul>` : ''}`;
  const fanNote = L('<p class="note">胡数（Hu points）相加，番（Fan）每 1 番乘 2。</p>', '<p class="note">Hu points are added; each Fan doubles the total.</p>');
  return `<h2>${L('1. 牌', '1. Tiles')}</h2>${s1}
    <h2>${L('2. 座位、发牌', '2. Seats and dealing')}</h2>${s2}
    <h2>${L('3. 吃、碰、杠', '3. Chow, Pung, Kong')}</h2>${s3}
    <h2>${L('4. 胡牌', '4. Winning')}</h2>${s4}
    <h2 id="rule-score">${L('5. 算分', '5. Scoring')}</h2>${fanNote}${s5}
    <h2>${L('6. 13 张版（快速）', '6. 13-tile version (quick)')}</h2>${L(
    `<p>${t13 ? '<b>这桌打的就是 13 张版。</b>' : ''}房主在房间里选「16 张（椒江）」或「13 张（快速）」，默认 16 张；一局中间不能换。和 16 张版只差这几条，其余（得（赖子）、吃碰杠、胡数番数、结算）全一样：</p>
     <ul><li>起手每人 13 张，庄家 14 张（抓 3 轮，庄家跳牌拿 2 张，另外三家各拿 1 张）。</li>
     <li>胡牌：4 组加 1 对将，胡的时候 14 张。</li>
     <li>白板不当花：没有花牌，也没有满贯。白板固定当作得（赖子）原来那张牌（不是万能牌）；清一色里白板做将、刻、杠只算混一色。得（赖子）正好是白板时，剩下的白板是得（赖子）；无赖子版白板是普通字牌。</li>
     <li>照样牌墙剩 ${R.reserveTiles} 张流局；起手少抓 12 张，能摸的牌更多。</li></ul>`,
    `<p>${t13 ? '<b>This table plays the 13-tile version.</b> ' : ''}The host picks "16 tiles (Jiaojiang)" or "13 tiles (quick)" in the room; 16 is the default, and it can't change during a round. Only these differ; everything else (Wilds, claims, Hu points, Fan, payment) is the same:</p>
     <ul><li>13 tiles each, 14 for the Dealer (3 rounds of 4; the Dealer jumps for 2, the others take 1 each).</li>
     <li>Win with 4 sets plus 1 pair, 14 tiles in total.</li>
     <li>White is not a flower: no flowers and no four-flower win. White always plays as the Wild's original tile (not a joker); in a full flush, a White in a pair, pung or kong makes it only a half flush. If White is flipped as the Wild, the other Whites are Wilds. Without Wilds, White is an ordinary honor tile.</li>
     <li>The round still ends in a draw at ${R.reserveTiles} tiles left; with 12 fewer tiles dealt, there are more draws to go round.</li></ul>`)}
    <h2>${L('7. 无赖子版', '7. No-wilds version')}</h2>${L(
    `<p>${nw ? '<b>这桌打的就是无赖子版。</b>' : ''}房主在房间里选「得（赖子）：有／无」，默认有；和 16／13 张互不影响，一局中间不能换。选「无」时：</p>
     <ul><li>不翻得（赖子），每张牌只当它自己用。</li>
     <li>白板固定当花（16 张版；13 张版白板是普通字牌），红中是普通牌。</li>
     <li>跟得（赖子）有关的番和胡都不算：${R.noWildsFan ? '' : '手里无得（赖子）、'}2 张得（赖子）、3 张得（赖子）、得（赖子）还原、自摸得（赖子）、未胡家 3 张得（赖子）${R.noWildsFan ? `；「无得（赖子）」照算 ${R.noWildsFan} 番` : ''}。其他番照旧。</li></ul>`,
    `<p>${nw ? '<b>This table plays without Wilds.</b> ' : ''}The host picks "Wilds (De): On / Off" in the room; On is the default. It is independent of 16/13 tiles and can't change during a round. With Wilds off:</p>
     <ul><li>No Wild is flipped; every tile stands only for itself.</li>
     <li>White is always the flower (16 tiles; in the 13-tile version White is an ordinary honor tile); Red is an ordinary tile.</li>
     <li>Every Wild-related Hu point and Fan is dropped: ${R.noWildsFan ? '' : 'No Wilds, '}2 or 3 Wilds in hand, Wild used as itself, Self-drawn Wild, and 3 Wilds in a non-winner's hand${R.noWildsFan ? `; "No Wilds" still gives ${R.noWildsFan} Fan` : ''}. All other Fan stay.</li></ul>`)}`;
}

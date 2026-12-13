// 「规则和算分」页：把 RULES.md 第 1–5 节写成表格。数值全部取自引擎配置，改配置这里跟着变。
import { DEFAULT_RULES as R } from '../engine/config';
import { code, lang } from './i18n';

const tile = (k: number, en: boolean) => `<span class="t lg"><img src="tiles/${en ? 'en/' : ''}${code(k)}.svg" alt="" draggable="false"></span>`;
const L = (zh: string, en: string) => (lang === 'zh' ? zh : en);
const table = (head: string[], rows: (string | number)[][]) =>
  `<table class="rt"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** 英文图例：牌面汉字对英文（英文模式下页面上只有这里和牌面、风字有汉字） */
export function legendHTML(wilds = true): string {
  const en = lang === 'en';
  // 角标和说明照设计稿的英文对照表（design/mockup/table.js legend）
  const rows: [number, string, string, string][] = [
    [27, '东', 'E', 'East wind'], [28, '南', 'S', 'South wind'], [29, '西', 'W', 'West wind'], [30, '北', 'N', 'North wind'],
    [31, '中', 'C', 'Red dragon'], [32, '发', 'F', 'Green dragon'], [33, '白', 'P', 'White · shown as a flower'],
    [4, '万', '5C', 'Characters 1–9 (1C–9C)'], [22, '筒', '5D', 'Dots 1–9 (1D–9D)'], [13, '条', '5B', 'Bamboo 1–9 (1B–9B)'],
  ];
  return `<div class="legend">${rows.map(([k, ch, key, word]) => `<div class="lg-row">${tile(k, en)}<b>${en ? key : ch}</b><span>${en ? word : ''}</span></div>`).join('')}
    ${wilds ? `<div class="lg-row"><span class="t lg"><img src="tiles/${en ? 'en/' : ''}p5.svg" alt="" draggable="false"><i class="de"></i></span><b>${en ? 'Wild' : '得'}</b><span>${en ? 'Wild (De): marked with a badge' : '角上有标记的是得'}</span></div>` : ''}</div>`;
}

/** tiles：当前房间的牌数版本；不在房间里按默认 16 张说，第 6 节单独讲 13 张版 */
export function rulesHTML(tiles: 13 | 16 = 16, wilds = true): string {
  const nw = !wilds; // 无赖子版（RULES.md 7）
  const h = R.hu, f = R.fan;
  const t13 = tiles === 13;
  const sets = t13 ? 4 : 5, total = tiles + 1;
  const s1 = L(
    `<p>136 张：万、条、筒 1–9 各 4 张，东南西北、中发白各 4 张。没有季节花。</p>
     <p><b>白板是花</b>：抓到就亮出，从牌墙尾补一张；每张 ${h.flower} 胡、${f.flower} 番。</p>
     ${nw ? '<p><b>这桌是无赖子版</b>：不翻得，每张牌只当它自己用；白板固定当花，红中是普通牌。</p>' : '<p><b>得</b>（财神、赖子）：发完牌从牌墙尾翻一张，同牌面的另外 3 张都是得，能顶替任何牌凑胡；打出的得别人不能吃碰杠胡。翻出的是白板时，剩下的白板是得，改由红中当花。</p>'}`,
    `<p>136 tiles: Characters, Bamboo and Dots 1–9, four of each; East, South, West, North, Red, Green and White, four of each. No season or plant flowers.</p>
     <p><b>White is the flower.</b> Reveal it when you get it and draw a replacement from the tail of the wall. Each flower is worth ${h.flower} Hu points and ${f.flower} Fan.</p>
     ${nw ? '<p><b>This table plays without Wilds.</b> No Wild is flipped and every tile stands only for itself; White is always the flower and Red is an ordinary tile.</p>' : `<p><b>Wild (De)</b>: after dealing, one tile is flipped from the tail. The other three tiles of that face are Wilds and can stand in for any tile. A discarded Wild cannot be claimed. If White is flipped, the remaining Whites are Wilds and Red becomes the flower.</p>`}`);
  const s2 = L(
    `<p>东家是庄家（Dealer），出牌顺序东 → 南 → 西 → 北。每局重新洗牌。</p>
     <p><b>掷骰开牌</b>：庄家掷两颗骰子得 N，从庄家数起数到第 N 家；那家再掷得 S，在他门前从右数 N + S 墩开口。${t13 ? '每人每次抓 4 张，抓 3 轮共 12 张；庄家再「跳牌」隔一墩拿上面那张、再拿下一墩上面那张，另外三家各拿 1 张：庄家 14 张，其他人 13 张。' : '每人每次抓 4 张，抓 4 轮共 16 张；庄家再隔一墩「跳牌」抓 1 张凑 17 张。'}${nw ? '无赖子局不翻得，' : '然后从牌墙尾翻得，'}按东南西北的顺序补花，庄家先出牌。</p>
     <p>庄家胡就连庄；闲家胡或流局，下一家做庄。</p>`,
    `<p>East is the Dealer (Zhuangjia); everyone else is a Non-dealer (Xianjia). Play goes East → South → West → North. Tiles are reshuffled every hand.</p>
     <p><b>Opening the wall.</b> The Dealer rolls two dice for N and counts N seats starting from the Dealer. That player rolls again for S and the wall opens N + S stacks from the right of their wall. ${t13 ? 'Everyone takes 4 tiles at a time for 3 rounds (12 tiles); the Dealer then jumps one stack and takes 2 tiles (the top of that stack and the top of the next), and the other three take 1 each: 14 for the Dealer, 13 for everyone else.' : 'Everyone takes 4 tiles at a time for 4 rounds (16 tiles); the Dealer then jumps one stack and takes a 17th tile.'} ${nw ? 'No Wild is flipped; ' : 'The Wild is flipped from the tail, '}flowers are replaced in East, South, West, North order, and the Dealer discards first.</p>
     <p>If the Dealer wins, they deal again. If a Non-dealer wins or the hand is a draw, the next seat deals.</p>`);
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
    `<p><b>胡</b>：${sets} 组（顺子、刻子或杠）加 1 对将，胡的时候 ${total} 张${nw ? '' : '；得能顶任何牌'}。点炮胡、自摸都算。没有七对、十三幺。</p>
     <p><b>满贯</b>：亮出 4 张花直接胡，按封顶算。<b>流局</b>：牌墙剩 ${R.reserveTiles} 张还没人胡，这局不算分。</p>`,
    `<p><b>Win (Hu)</b>: ${sets} sets (runs, pungs or kongs) plus 1 pair, ${total} tiles in total.${nw ? '' : ' Wilds can stand in for any tile.'} You can win on a discard (the discarder made a Deal-in, or Dianpao) or by Self-draw (Zimo). No seven pairs or thirteen orphans.</p>
     <p><b>Four flowers</b>: revealing 4 flowers wins immediately at the cap. <b>Draw</b>: if nobody wins before ${R.reserveTiles} tiles remain, the hand scores nothing.</p>`);
  const huRows = [
    [L('明刻（碰）', 'Exposed pung'), h.pungSimple, h.pungHonor],
    [L('暗刻', 'Concealed pung'), h.concealedPungSimple, h.concealedPungHonor],
    [L('明杠、补杠', 'Exposed or added kong'), h.exposedKongSimple, h.exposedKongHonor],
    [L('暗杠', 'Concealed kong'), h.concealedKongSimple, h.concealedKongHonor],
  ];
  const huExtra = [
    [L('自家门风的将', 'Pair of your seat wind'), h.pairSeatWind],
    [L('中、发的将', 'Pair of Red or Green'), h.pairDragon],
    [L('每张花', 'Each flower'), h.flower],
    [L('单吊', 'Single wait (pair)'), h.singleWait],
    [L('嵌档（胡顺子中间张）', 'Middle wait'), h.closedWait],
    [L('靠柄（12 胡 3、89 胡 7）', 'Edge wait (12 for 3, 89 for 7)'), h.edgeWait],
    [L('自摸', 'Self-draw'), h.selfDraw],
    [L('底胡（只有胡家）', 'Base (winner only)'), R.baseHu],
  ];
  const w = f.wildCount;
  const fanRows = [
    [L('每张花', 'Each flower'), f.flower],
    [L('自家门风的刻、杠', 'Pung or kong of your seat wind'), f.seatWindPung],
    [L('中、发的刻、杠', 'Pung or kong of Red or Green'), f.dragonPung],
    [L('清一色', 'Full flush (one suit only)'), f.pureSuit],
    [L('混一色', 'Half flush (one suit plus honors)'), f.mixedSuit],
    [L('碰碰胡', 'All pungs'), f.allPungs],
    [L('平胡（除将全是顺子，不是单吊、嵌档、靠柄）', 'All chows (open wait only)'), f.pingHu],
    ...(nw ? (R.noWildsFan ? [[L('无得', 'No Wilds'), R.noWildsFan]] : []) : [
      [L('手里一张得都没有', 'No Wilds in hand'), w[0]],
      [L('手里 2 张得', '2 Wilds in hand'), w[2]],
      [L('手里 3 张得', '3 Wilds in hand'), w[3]],
      [L('得还原（每张）', 'Wild used as itself (each)'), f.wildNatural],
    ]),
    [L('杠上开花', 'Win on kong replacement'), f.kongBloom],
    [L('抢杠胡', 'Robbing the kong'), f.robKong],
    [L('海底捞月（最后一张自摸）', 'Self-draw on the last tile'), f.lastTile],
    [L('大吊车（只剩 1 张单钓）', 'Big hook (one tile left in hand)'), f.bigHook],
    ...(nw ? [] : [[L('自摸得', 'Self-drawn Wild'), f.selfDrawWild]]),
    [L('四风会齐', 'Four winds'), `${f.fourWinds} (${L('封顶', 'cap')})`],
  ];
  const capMoney = Math.ceil(R.cap / R.moneyDivisor);
  const s5 = `
    <h3>${L('5.1 胡数（相加）', '5.1 Hu points (added)')}</h3>
    ${table([L('项目', 'Item'), L('2–8 数牌', 'Tiles 2–8'), L('一九、风、中发', '1, 9, winds, dragons')], huRows)}
    ${table([L('项目', 'Item'), L('胡数', 'Hu points')], huExtra)}
    ${nw ? '' : `<p class="note">${L('除了吃碰杠出去的牌和亮出的花，上面每一项都能用得凑。', 'Wilds can fill any item above except melds already exposed and flowers.')}</p>`}
    <h3>${L('5.2 番数（每 1 番乘 2）', '5.2 Fan (each Fan doubles)')}</h3>
    ${table([L('项目', 'Item'), L('番', 'Fan')], fanRows)}
    <h3>${L('5.3 牌点', '5.3 Points')}</h3>
    <ul><li>${L(`胡家：牌点 = 胡数（含底胡 ${R.baseHu}）× 2^番数`, `Winner: points = Hu points (including the base ${R.baseHu}) × 2^Fan`)}</li>
    <li>${L('未胡家：牌点 = 胡数 × 2^番数，只算刻、杠、将和花；番只算花、门风刻杠、中发刻杠。', 'Other players: points = Hu points × 2^Fan, counting only pungs, kongs, pairs and flowers; Fan only from flowers, seat-wind sets and dragon sets.')}</li>
    <li>${L(`不是整 ${R.roundTo} 就往上进位：132 记 140。`, `Round up to the next ${R.roundTo}: 132 becomes 140.`)}</li>
    <li>${L(`封顶（劣子）：${R.cap} 及以上按 ${R.cap} 算。`, `Cap (Liezi): ${R.cap} or more counts as ${R.cap}.`)}</li></ul>
    <h3>${L('5.4 结算', '5.4 Payment')}</h3>
    <ul><li>${L(`钱 = 牌点 ÷ ${R.moneyDivisor} × w，有小数往上进位。两家里有庄家 w = 1；两家都是闲家 w = ½。`, `Money = points ÷ ${R.moneyDivisor} × w, rounded up. w = 1 if either player is the Dealer, ½ between two Non-dealers.`)}</li>
    <li>${L('每个未胡家付胡家「胡家牌点 × w」。', "Each other player pays the winner the winner's points × w.")}</li>
    <li>${L('未胡家之间两两比牌点，少的付差额 × w 给多的。', 'Each pair of other players compares points; the lower pays the difference × w.')}</li>
    <li>${L(`劣子不减半：胡家是劣子，每家付 ${capMoney}；未胡家是劣子，其他非劣子的未胡家各付他 ${capMoney}；两个劣子互不付。`, `The cap is never halved: a capped winner gets ${capMoney} from everyone; a capped other player gets ${capMoney} from each uncapped other player; two capped players pay each other nothing.`)}</li></ul>
    <h3>${L('例：庄家自摸', 'Example: the Dealer self-draws')}</h3>
    <p>${L('庄家 32 胡 2 番 = 128 → 130；南 10、西 40、北 0。', 'Dealer 32 Hu × 2² = 128 → 130; South 10, West 40, North 0.')}</p>
    ${table([L('谁付谁', 'Who pays whom'), L('怎么算', 'How'), L('钱', 'Money')], [
      [L('南、西、北 → 庄家', 'South, West, North → Dealer'), '130 ÷ 10', L('各 13', '13 each')],
      [L('南 → 西', 'South → West'), '(40 − 10) ÷ 20 = 1.5 → 2', 2],
      [L('北 → 西', 'North → West'), '40 ÷ 20', 2],
      [L('北 → 南', 'North → South'), '10 ÷ 20 = 0.5 → 1', 1],
    ])}
    <p>${L('净输赢：庄 +39，南 −14，西 −9，北 −16。', 'Net: Dealer +39, South −14, West −9, North −16.')}</p>`;
  const fanNote = L('<p class="note">胡数（Hu points）相加，番（Fan）每 1 番乘 2。</p>', '<p class="note">Hu points are added; each Fan doubles the total.</p>');
  return `<h2>${L('1. 牌', '1. Tiles')}</h2>${s1}
    <h2>${L('2. 座位、发牌', '2. Seats and dealing')}</h2>${s2}
    <h2>${L('3. 吃、碰、杠', '3. Chow, Pung, Kong')}</h2>${s3}
    <h2>${L('4. 胡牌', '4. Winning')}</h2>${s4}
    <h2>${L('5. 算分', '5. Scoring')}</h2>${fanNote}${s5}
    <h2>${L('6. 13 张版（快速）', '6. 13-tile version (quick)')}</h2>${L(
    `<p>${t13 ? '<b>这桌打的就是 13 张版。</b>' : ''}房主在房间里选「16 张（椒江）」或「13 张（快速）」，默认 16 张；一局中间不能换。和 16 张版只差这几条，其余（得、花、吃碰杠、胡数番数、结算）全一样：</p>
     <ul><li>起手每人 13 张，庄家 14 张（抓 3 轮，庄家跳牌拿 2 张，另外三家各拿 1 张）。</li>
     <li>胡牌：4 组加 1 对将，胡的时候 14 张。</li>
     <li>照样牌墙剩 ${R.reserveTiles} 张流局；起手少抓 12 张，能摸的牌更多。</li></ul>`,
    `<p>${t13 ? '<b>This table plays the 13-tile version.</b> ' : ''}The host picks "16 tiles (Jiaojiang)" or "13 tiles (quick)" in the room; 16 is the default, and it can't change mid-hand. Only these differ; everything else (Wilds, flowers, claims, Hu points, Fan, payment) is the same:</p>
     <ul><li>13 tiles each, 14 for the Dealer (3 rounds of 4; the Dealer jumps for 2, the others take 1 each).</li>
     <li>Win with 4 sets plus 1 pair, 14 tiles in total.</li>
     <li>The hand is still a draw at ${R.reserveTiles} tiles left; with 12 fewer tiles dealt, there are more draws to go round.</li></ul>`)}
    <h2>${L('7. 无赖子版', '7. No-wilds version')}</h2>${L(
    `<p>${nw ? '<b>这桌打的就是无赖子版。</b>' : ''}房主在房间里选「得（赖子）：有／无」，默认有；和 16／13 张互不影响，一局中间不能换。选「无」时：</p>
     <ul><li>不翻得，每张牌只当它自己用。</li>
     <li>白板固定当花，红中是普通牌。</li>
     <li>跟得有关的番和胡都不算：${R.noWildsFan ? '' : '无得、'}2 张得、3 张得、得还原、自摸得、未胡家 3 张得${R.noWildsFan ? `；「无得」照算 ${R.noWildsFan} 番` : ''}。其他番照旧。</li></ul>`,
    `<p>${nw ? '<b>This table plays without Wilds.</b> ' : ''}The host picks "Wilds (De): On / Off" in the room; On is the default. It is independent of 16/13 tiles and can't change mid-hand. With Wilds off:</p>
     <ul><li>No Wild is flipped; every tile stands only for itself.</li>
     <li>White is always the flower; Red is an ordinary tile.</li>
     <li>Every Wild-related Hu point and Fan is dropped: ${R.noWildsFan ? '' : 'No Wilds, '}2 or 3 Wilds in hand, Wild used as itself, Self-drawn Wild, and 3 Wilds in a non-winner's hand${R.noWildsFan ? `; "No Wilds" still gives ${R.noWildsFan} Fan` : ''}. All other Fan stay.</li></ul>`)}`;
}

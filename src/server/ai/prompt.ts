// 把局面写成给大模型看的文字，加一份带编号的合法动作清单
import { kindAs, legal, type Action, type Game, type Meld } from '../../engine/game';
import { PHRASES, WILD_IDS } from '../../engine/chat';
/** 大模型能选的快捷语：赖子梗说的是真手牌，不给模型选（老大 12-14） */
const AI_SAY = PHRASES.map((p, i) => [i, p] as const).filter(([i]) => !(WILD_IDS as readonly number[]).includes(i));
import { kindName, kindOf, seatWind } from '../../engine/tiles';
import { PERSONA_PROMPTS, SYSTEM_PROMPT } from './prompts.gen';

/** 系统提示词按房间设置改：13 张版起手 13/14 张、4 组 + 1 对（RULES.md 6）；无赖子版去掉得和得的番（RULES.md 7） */
export function systemPrompt(tiles?: 13 | 16, wilds = true): string {
  let p = SYSTEM_PROMPT;
  if (tiles === 13) {
    // 13 张版白板不当花（RULES.md 6，v2）
    p = p.replace(/- 白板是花：[^\n]*\n/, wilds ? '- 白板不是花：没有花牌。白板固定当作得原来那张牌（不是万能牌），比如得是五万，白板就当五万用，能吃碰杠做将；得正好是白板时，剩下的白板都是得。\n' : '- 白板不是花，是普通字牌，和红中、发财一样（刻杠 1 番、将 2 胡）。\n');
    p = p
      .replace('起手 16 张，庄家 17 张。', '这桌打 13 张版：起手 13 张，庄家 14 张。')
      .replace('胡牌：5 组（顺子、刻子、杠）加 1 对将。', '胡牌：4 组（顺子、刻子、杠）加 1 对将。');
  }
  if (!wilds) {
    p = p
      .replace('翻出的得是白板时，改由红中当花。', '')
      .replace(/- 得（赖子）：[^\n]*\n/, '- 这桌是无赖子版：没有得（赖子），每张牌只当它自己用；' + (tiles === 13 ? '白板是普通字牌。' : '白板固定当花，红中是普通牌。') + '\n')
      .replace('手里无得 1、2 张得 1、3 张得 2；得还原每张 1；', '')
      .replace('杠上开花、抢杠、海底捞月、大吊车、自摸得各 1', '杠上开花、抢杠、海底捞月、大吊车各 1')
      .replace(/- 得是宝：[^\n]*\n/, '');
  }
  return p;
}

/** 性格提示词：无赖子局里去掉「留得」之类的话 */
export function personaPrompt(persona: string, wilds = true): string {
  const p = PERSONA_PROMPTS[persona] ?? '';
  return wilds ? p : p.replace(/、?留得做劣子/g, '');
}

const SEAT_NAME = ['东', '南', '西', '北'];
const meldText = (m: Meld) => {
  const name = { chi: '吃', peng: '碰', mgang: '明杠', bgang: '明杠', agang: '暗杠' }[m.type];
  if (m.type === 'chi') return `${name} ${kindName(m.kind)}${kindName(m.kind + 1)}${kindName(m.kind + 2)}`;
  return `${name} ${kindName(m.kind)}`;
};

export interface Choice { action: Action; label: string }

/** 列出这一步可选的动作（能胡的情况不问模型，直接胡） */
export function choicesFor(g: Game, seat: number): Choice[] {
  const L = legal(g, seat);
  const out: Choice[] = [];
  if (g.phase === 'play' && g.turn === seat) {
    for (const k of L.gangs) out.push({ action: { type: 'gang', kind: k }, label: `杠 ${kindName(k)}` });
    const seen = new Set<number>();
    for (const t of L.discard) {
      const k = kindOf(t);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ action: { type: 'discard', tile: t }, label: `打出 ${kindName(k)}${k === g.deKind ? '（得）' : ''}` });
    }
  } else if (L.claim && !L.responded) {
    const c = L.claim;
    const d = g.discard ? kindName(kindOf(g.discard.tile)) : '';
    out.push({ action: { type: 'pass' }, label: '过' });
    if (c.gang) out.push({ action: { type: 'gang', kind: kindOf(g.discard!.tile) }, label: `明杠 ${d}` });
    if (c.peng) out.push({ action: { type: 'peng' }, label: `碰 ${d}` });
    for (const pair of c.chi) out.push({ action: { type: 'chi', tiles: pair }, label: `吃 ${d}（用 ${pair.map((t) => kindName(kindOf(t))).join('、')}）` });
  }
  return out;
}

export function describe(g: Game, seat: number, choices: Choice[]): string {
  const me = g.p[seat];
  const lines: string[] = [];
  const rel = (s: number) => (s === seat ? '你' : ['', '下家', '对家', '上家'][(s - seat + 4) % 4]);
  lines.push(`你是${SEAT_NAME[(seat - g.dealer + 4) % 4]}家（门风${kindName(seatWind(seat, g.dealer))}）。庄家：${rel(g.dealer)}。`);
  lines.push(`${g.deKind < 0 ? '这桌无赖子，没有得。' : `得：${kindName(g.deKind)}（手里的${kindName(g.deKind)}都是万能牌）。`}${g.flowerKind >= 0 ? `花：${kindName(g.flowerKind)}。` : (g.whiteAs ?? -1) >= 0 ? `白板当${kindName(g.whiteAs)}用（不是万能牌）。` : '没有花。'}牌墙还能摸 ${Math.max(0, g.wall.length - g.rules.reserveTiles)} 张。`);
  const hand = me.hand.slice().sort((a, b) => a - b).map((t) => kindName(kindOf(t)) + (kindOf(t) === g.deKind ? '[得]' : kindAs(g, t) !== kindOf(t) ? `[当${kindName(kindAs(g, t))}]` : ''));
  lines.push(`你的手牌（${hand.length} 张）：${hand.join(' ')}`);
  if (g.turn === seat && g.drawn >= 0) lines.push(`你刚摸到：${kindName(kindOf(g.drawn))}`);
  if (me.melds.length) lines.push(`你亮出的：${me.melds.map(meldText).join('；')}`);
  if (me.flowers.length) lines.push(`你亮出的花：${me.flowers.length} 张`);
  lines.push('');
  for (let i = 1; i < 4; i++) {
    const s = (seat + i) % 4;
    const p = g.p[s];
    const melds = p.melds.map((m) => (m.type === 'agang' ? '暗杠 ?' : meldText(m))).join('；') || '无';
    const disc = p.discards.map((t) => kindName(kindOf(t))).join(' ') || '无';
    lines.push(`${rel(s)}（${SEAT_NAME[(s - g.dealer + 4) % 4]}家）：手牌 ${p.hand.length} 张；亮出 ${melds}；花 ${p.flowers.length}；打过 ${disc}`);
  }
  lines.push(`你打过：${me.discards.map((t) => kindName(kindOf(t))).join(' ') || '无'}`);
  lines.push('');
  if (g.phase !== 'play' && g.discard) lines.push(`${rel(g.discard.seat)}刚打出 ${kindName(kindOf(g.discard.tile))}。`);
  lines.push('可选动作（只能选一个编号）：');
  choices.forEach((c, i) => lines.push(`${i}. ${c.label}`));
  lines.push('');
  lines.push('快捷语（say 字段可选，大多数时候填 -1）：' + AI_SAY.map(([i, p]) => `${i}=${p}`).join('；'));
  return lines.join('\n');
}

/** 解析模型回答：取第一个 JSON 对象 */
export function parseReply(text: string, n: number): { a: number; why: string; whyEn: string; say: number } | null {
  const m = text.match(/\{[\s\S]*?\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]);
    const a = Number(o.a);
    if (!Number.isInteger(a) || a < 0 || a >= n) return null;
    const say = Number.isInteger(Number(o.say)) && Number(o.say) >= 0 && AI_SAY.some(([i]) => i === Number(o.say)) ? Number(o.say) : -1;
    return { a, why: typeof o.why === 'string' ? o.why.slice(0, 40) : '', whyEn: typeof o.why_en === 'string' ? o.why_en.replace(/[^\x20-\x7e]/g, '').slice(0, 80) : '', say };
  } catch { return null; }
}

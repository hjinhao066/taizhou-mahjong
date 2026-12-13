// 轮到你提示：什么时候算「轮到自己」（纯函数，不碰 DOM，单元测试直接测它）
import { handKey } from './hand-key';

export type CueKind = '' | 'play' | 'claim';
export interface Cue { kind: CueKind; key: string; btns: boolean }
const NONE: Cue = { kind: '', key: '', btns: false };

/** 现在该不该提示、提示哪种（纯函数：只看服务器发来的牌桌状态） */
export function cueOf(v: any, watch: boolean): Cue {
  const g = v?.game;
  if (!g || watch || v.stage !== 'playing' || !(v.me >= 0)) return NONE;
  if (v.seats?.[v.me]?.auto) return NONE; // 托管中电脑替你打，别催
  const L = g.legal;
  if (!L) return NONE;
  const base = handKey(v) + ':';
  if (g.phase === 'play' && g.turn === v.me) {
    // 被吃、碰、明杠的弃牌从牌河移到副露。补杠保留原碰的来源，暗杠的 from 为 -1。
    // 合计自己实际打过的张数，既不漏掉下一轮，也不会因同一轮的杠后补牌再响。
    let n = g.players?.[v.me]?.discards?.length ?? 0;
    for (const p of g.players ?? []) {
      for (const meld of p?.melds ?? []) if (meld.from === v.me) n++;
    }
    return { kind: 'play', key: `${base}p${n}`, btns: !!L.hu || !!L.gangs?.length };
  }
  if ((g.phase === 'claim' || g.phase === 'robkong') && L.claim && !L.responded) {
    // 每张牌一局里只会被打出（补杠）一次：用牌的编号区分
    const src = g.discard ?? g.rob;
    return { kind: 'claim', key: `${base}c${g.phase}:${src?.seat ?? ''}:${src?.tile ?? ''}`, btns: true };
  }
  return NONE;
}

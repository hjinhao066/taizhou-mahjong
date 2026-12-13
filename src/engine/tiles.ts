// 牌：kind 0–33。0–8 万，9–17 条，18–26 筒，27 东 28 南 29 西 30 北，31 中 32 发 33 白。
// 每张实体牌 id 0–135，kind = id >> 2。
export const KINDS = 34;
export const EAST = 27, SOUTH = 28, WEST = 29, NORTH = 30, RED = 31, GREEN = 32, WHITE = 33;
export const kindOf = (id: number) => id >> 2;
export const isSuit = (k: number) => k < 27;
export const suitOf = (k: number) => (k < 27 ? Math.floor(k / 9) : -1);
export const rankOf = (k: number) => (k < 27 ? (k % 9) + 1 : 0);
export const isHonor = (k: number) => k >= 27;
export const isTerminalOrHonor = (k: number) => k >= 27 || k % 9 === 0 || k % 9 === 8;
export const isWind = (k: number) => k >= 27 && k <= 30;
export const isDragon = (k: number) => k === RED || k === GREEN;
export const seatWind = (seat: number, dealer: number) => EAST + ((seat - dealer + 4) % 4);

const SUIT_NAME = ['万', '条', '筒'];
const HONOR_NAME = ['东', '南', '西', '北', '中', '发', '白'];
const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
export function kindName(k: number): string {
  if (k < 27) return NUM[k % 9] + SUIT_NAME[Math.floor(k / 9)];
  return HONOR_NAME[k - 27];
}
/** 测试用记法："123m 456s 789p 1z"，z: 1东2南3西4北5中6发7白 */
export function parseKinds(s: string): number[] {
  const out: number[] = [];
  for (const part of s.trim().split(/\s+/)) {
    if (!part) continue;
    const suit = part[part.length - 1];
    const base = { m: 0, s: 9, p: 18, z: 27 }[suit];
    if (base === undefined) throw new Error('bad tile ' + part);
    for (const ch of part.slice(0, -1)) out.push(base + Number(ch) - 1);
  }
  return out;
}

export function countsOf(kinds: number[]): number[] {
  const c = new Array(KINDS).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

/** 可复现的随机数（测试和压测用）；线上用 crypto */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function cryptoRandom(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}
export function shuffle<T>(arr: T[], rnd: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

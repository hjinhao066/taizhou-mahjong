/** 作废重发会沿用局号，gid 才能区分两副牌。旧存档没有 gid 时沿用原来的标识。 */
export function handKey(v: { code: string; handNo: number; gid?: string }) {
  return `${v.code}:${v.handNo}` + (v.gid ? ':' + v.gid : '');
}

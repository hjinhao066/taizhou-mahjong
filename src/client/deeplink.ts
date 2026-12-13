// 规则深链接（RULES v2，老大 12-13）：/?rules=score 或 #rules-score 打开规则并滚到「5. 算分」；
// ?rules=1 或 #rules 只打开规则。语言照样跟 ?lang=。
export type RulesLink = 'score' | 'top' | null;
export function rulesLink(search: string, hash: string): RulesLink {
  const v = new URLSearchParams(search).get('rules');
  const h = hash.replace(/^#/, '');
  if (v === 'score' || h === 'rules-score') return 'score';
  if (v !== null || h === 'rules') return 'top';
  return null;
}

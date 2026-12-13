// 可选的 AI：规则机器人（免费）+ 四家大模型。价格单位：美元 / 百万 token。
export type Provider = 'rule' | 'anthropic' | 'openrouter' | 'deepseek' | 'minimax';
export interface ModelInfo {
  id: string; provider: Provider; model: string; label: string;
  inPrice: number; outPrice: number; paid: boolean;
  /** 推理关不掉的模型（OpenRouter 报 "Reasoning is mandatory"）：留低强度推理，输出上限放宽 */
  mustReason?: boolean;
}
export const MODELS: ModelInfo[] = [
  { id: 'rule', provider: 'rule', model: '', label: '规则机器人', inPrice: 0, outPrice: 0, paid: false },
  { id: 'or-ds-flash', provider: 'openrouter', model: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek Flash（OpenRouter）', inPrice: 0.05, outPrice: 0.48, paid: true },
  // MiniMax Flash（OpenRouter）12-12 实测：推理关不掉，每步 16 秒、4 次只 1 次合法 JSON，过不了 8 秒超时，不放进列表。要试可选 "or:minimax/minimax-m3.1-flash"。
  { id: 'haiku', provider: 'anthropic', model: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', inPrice: 0.1, outPrice: 0.5, paid: true },
  { id: 'sonnet', provider: 'anthropic', model: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', inPrice: 2, outPrice: 10, paid: true },
  { id: 'opus', provider: 'anthropic', model: 'claude-opus-5-5', label: 'Claude Opus 5.5', inPrice: 4, outPrice: 20, paid: true },
  { id: 'deepseek', provider: 'deepseek', model: 'deepseek-chat', label: 'DeepSeek 官方', inPrice: 0.28, outPrice: 0.42, paid: true },
  { id: 'minimax', provider: 'minimax', model: 'MiniMax-M3', label: 'MiniMax 官方', inPrice: 0.3, outPrice: 1.2, paid: true },
];
/** 一次调用最多输出多少 token（providers 用它设 max_tokens，预算闸用它算最坏花费） */
export function maxOutTokens(m: ModelInfo): number {
  return m.provider === 'anthropic' ? 2000 : m.mustReason ? 1500 : 800;
}
/** 一次调用最坏花多少钱：输入按 1 字 1 token 往高估（中文实际更少），全按缓存写入价；输出按上限 */
export function worstCost(m: ModelInfo, promptChars: number): number {
  // or: 任意模型的单价是占位（实际按 OpenRouter 回报的花费记），预留时按贵模型的价估，宁多勿少
  const inP = m.id.startsWith('or:') ? Math.max(m.inPrice, 15) : m.inPrice;
  const outP = m.id.startsWith('or:') ? Math.max(m.outPrice, 75) : m.outPrice;
  return (promptChars * 1.25 * inP + maxOutTokens(m) * outP) / 1e6;
}

/** OpenRouter 任意模型：id 写成 "or:厂商/模型"，价格按 OpenRouter 返回的实际花费记 */
export function resolveModel(id: string): ModelInfo | null {
  const m = MODELS.find((x) => x.id === id);
  if (m) return m;
  if (/^or:[a-z0-9._-]+\/[a-z0-9._:-]+$/i.test(id) && id.length <= 80) {
    return { id, provider: 'openrouter', model: id.slice(3), label: id.slice(3) + '（OpenRouter）', inPrice: 1, outPrice: 4, paid: true };
  }
  return null;
}
export const PERSONAS = ['稳健老手', '激进赌徒', '话痨阿姨', '冷面高手'] as const;

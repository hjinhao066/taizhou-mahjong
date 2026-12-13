// 大模型适配层：Anthropic 用官方 SDK；OpenRouter / DeepSeek / MiniMax 都是 OpenAI 兼容接口
import Anthropic from '@anthropic-ai/sdk';
import { maxOutTokens, type ModelInfo } from './catalog';

export interface Keys { ANTHROPIC_API_KEY?: string; OPENROUTER_API_KEY?: string; DEEPSEEK_API_KEY?: string; MINIMAX_API_KEY?: string }
export interface CallResult { text: string; inTok: number; outTok: number; cost: number; ms: number }

const SCHEMA = {
  type: 'object',
  properties: { a: { type: 'integer' }, why: { type: 'string' }, why_en: { type: 'string' }, say: { type: 'integer' } },
  required: ['a', 'why', 'why_en', 'say'],
  additionalProperties: false,
};

export function hasKey(m: ModelInfo, k: Keys): boolean {
  switch (m.provider) {
    case 'rule': return true;
    case 'anthropic': return !!k.ANTHROPIC_API_KEY;
    case 'openrouter': return !!k.OPENROUTER_API_KEY;
    case 'deepseek': return !!k.DEEPSEEK_API_KEY;
    case 'minimax': return !!k.MINIMAX_API_KEY;
  }
}

export async function callModel(m: ModelInfo, keys: Keys, system: string, user: string, timeoutMs: number): Promise<CallResult> {
  const t0 = Date.now();
  if (m.provider === 'anthropic') {
    const client = new Anthropic({ apiKey: keys.ANTHROPIC_API_KEY, timeout: timeoutMs, maxRetries: 0 });
    const r = await client.messages.create({
      model: m.model,
      max_tokens: maxOutTokens(m),
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    } as Anthropic.MessageCreateParamsNonStreaming);
    const u = r.usage;
    const cacheRead = u.cache_read_input_tokens ?? 0, cacheWrite = u.cache_creation_input_tokens ?? 0;
    const inTok = u.input_tokens + cacheRead + cacheWrite;
    const cost = ((u.input_tokens + cacheRead * 0.1 + cacheWrite * 1.25) * m.inPrice + u.output_tokens * m.outPrice) / 1e6;
    // 拒答也照样计费：把实际花费带出去记账（dir2b F6）
    if (r.stop_reason === 'refusal') throw Object.assign(new Error('refusal'), { cost });
    let text = '';
    for (const b of r.content) if (b.type === 'text') text += b.text;
    return { text, inTok, outTok: u.output_tokens, cost, ms: Date.now() - t0 };
  }
  const base = { openrouter: 'https://openrouter.ai/api/v1', deepseek: 'https://api.deepseek.com/v1', minimax: 'https://api.minimax.io/v1' }[m.provider as 'openrouter'];
  const key = { openrouter: keys.OPENROUTER_API_KEY, deepseek: keys.DEEPSEEK_API_KEY, minimax: keys.MINIMAX_API_KEY }[m.provider as 'openrouter'];
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const body: Record<string, unknown> = {
      model: m.model,
      max_tokens: maxOutTokens(m),
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      response_format: { type: 'json_object' },
    };
    if (m.provider === 'openrouter') { body.usage = { include: true }; body.reasoning = m.mustReason ? { effort: 'low', exclude: true } : { enabled: false }; } // 推理会吃掉输出上限（实测 300 token 全被推理占满、JSON 被截断）
    const res = await fetch(base + '/chat/completions', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, 'x-title': 'Taizhou Mahjong' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error('http ' + res.status);
    const j = (await res.json()) as any;
    const text = j.choices?.[0]?.message?.content ?? '';
    const inTok = j.usage?.prompt_tokens ?? 0, outTok = j.usage?.completion_tokens ?? 0;
    const cost = typeof j.usage?.cost === 'number' ? j.usage.cost : (inTok * m.inPrice + outTok * m.outPrice) / 1e6;
    return { text, inTok, outTok, cost, ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

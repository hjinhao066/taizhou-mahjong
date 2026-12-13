// 语音闸（老大 12-13：快捷语、连庄放出来是浏览器机器音）：代码里会放的每一句配音，{zh,en} × {m1,m2,f1,f2} 都要有 mp3。
// 会放的句子从源码里读：有录音的快捷语 = src/engine/chat.ts 的 QUICK_COUNT，后面的电脑接话只显示文字；吃碰杠胡自摸 = main.ts 的 CALL_KEY；
// 牌名 = 34 张牌（i18n.ts code()）；连庄 = streak.ts 的 'streak-' + Math.min(…, N) 和其余 'streak-xxx' 字面量。
// 用法：node scripts/check-voice.mjs [目录，默认 static/voice]；build.mjs（有 static/voice 时）和 check-public.mjs 都会调。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const src = (f) => readFileSync(new URL(f, root), 'utf8');
export const LANGS = ['zh', 'en'];
export const VOICES = ['m1', 'm2', 'f1', 'f2'];

export function voiceKeys() {
  const chat = src('src/engine/chat.ts');
  const count = (name) => {
    const m = chat.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`));
    if (!m) throw new Error(`chat.ts 里找不到 ${name}`);
    return (m[1].match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g) ?? []).length;
  };
  const n = count('PHRASES');
  if (n !== count('PHRASES_EN')) throw new Error('PHRASES 和 PHRASES_EN 条数不一样');
  const main = src('src/client/main.ts');
  const ck = main.match(/const CALL_KEY[^=]*=\s*\{([^}]*)\}/);
  if (!ck) throw new Error('main.ts 里找不到 CALL_KEY');
  // 有配音的句数：VOICED_COUNT（快捷语 + 电脑接话），playVoice 按它截断
  const spoken = Number(chat.match(/export const VOICED_COUNT = (\d+)/)?.[1]);
  if (!Number.isInteger(spoken) || spoken < 22 || spoken > n || !main.includes('if (i >= VOICED_COUNT) return;'))
    throw new Error('检查录音快捷语范围与 playVoice 是否一致');
  const calls = [...new Set([...ck[1].matchAll(/:\s*'([a-z]+)'/g)].map((m) => m[1]))];
  const tiles = [...'123456789'].flatMap((d) => ['m' + d, 's' + d, 'p' + d]).concat(['we', 'ws', 'ww', 'wn', 'dr', 'dg', 'dw']).map((c) => 't-' + c);
  const streakSrc = src('src/client/streak.ts');
  const cap = streakSrc.match(/'streak-'\s*\+\s*Math\.min\([^,]+,\s*(\d+)\)/);
  if (!cap) throw new Error("streak.ts 里找不到 'streak-' + Math.min(…, N)");
  const streak = Array.from({ length: Number(cap[1]) }, (_, i) => 'streak-' + (i + 1));
  for (const m of streakSrc.matchAll(/'(streak-[a-z]+)'/g)) streak.push(m[1]);
  // 放配音的地方就这几处（快捷语、报牌名、吃碰杠胡、连庄、破庄）：新加一处就要在这里把它的 key 算进来，不然这里先失败
  const sites = ['src/client/main.ts', 'src/client/streak.ts', ...readdirSync(new URL('src/client/', root)).filter((f) => f.endsWith('.ts') && !['main.ts', 'streak.ts', 'audio.ts'].includes(f)).map((f) => 'src/client/' + f)]
    .map((f) => [f, (src(f).match(/audio\.say(Many)?\(/g) ?? []).length]).filter(([, k]) => k > 0).map(([f, k]) => `${f}:${k}`).join(' ');
  const KNOWN = 'src/client/main.ts:3 src/client/streak.ts:2';
  if (sites !== KNOWN) throw new Error(`放配音的调用变了（现在 ${sites}，登记的是 ${KNOWN}）：把新句子的 key 加进 scripts/check-voice.mjs 和 gen-voice.py，再改 KNOWN`);
  return [...Array.from({ length: spoken }, (_, i) => 'p' + i), ...calls, ...tiles, ...new Set(streak)];
}

/** 返回缺的文件（相对 dir 的路径）；空数组 = 全齐 */
export function missingVoice(dir) {
  const keys = voiceKeys();
  const miss = [];
  for (const l of LANGS) for (const v of VOICES) {
    const d = `${dir}/${l}/${v}`;
    const have = existsSync(d) ? new Set(readdirSync(d)) : new Set();
    for (const k of keys) if (!have.has(k + '.mp3')) miss.push(`${l}/${v}/${k}.mp3`);
  }
  return miss;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] || fileURLToPath(new URL('static/voice', root));
  const miss = missingVoice(dir);
  if (miss.length) {
    console.error(`语音缺 ${miss.length} 个文件（${dir}）：\n- ${miss.slice(0, 40).join('\n- ')}${miss.length > 40 ? `\n…还有 ${miss.length - 40} 个` : ''}\n用 scripts/gen-voice.py 补。`);
    process.exit(1);
  }
  console.log(`语音齐了：${voiceKeys().length} 句 × ${LANGS.length} 种语言 × ${VOICES.length} 个声音`);
}

// 把 prompts/*.md 打包成 TS 模块（Worker 和测试都能直接 import）
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const root = fileURLToPath(new URL('..', import.meta.url));
const system = fs.readFileSync(root + 'prompts/system.md', 'utf8');
const personas = {};
let cur = null;
for (const line of fs.readFileSync(root + 'prompts/personas.md', 'utf8').split('\n')) {
  const m = line.match(/^#\s+(.+)$/);
  if (m) { cur = m[1].trim(); personas[cur] = ''; continue; }
  if (cur && line.trim()) personas[cur] += (personas[cur] ? '\n' : '') + line.trim();
}
const out = `// 由 scripts/gen-prompts.mjs 从 prompts/ 生成，别手改\nexport const SYSTEM_PROMPT = ${JSON.stringify(system)};\nexport const PERSONA_PROMPTS: Record<string, string> = ${JSON.stringify(personas, null, 2)};\n`;
// 内容不变时不触发 Wrangler 重启，避免本地对局掉线。
const target = root + 'src/server/ai/prompts.gen.ts';
if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== out) fs.writeFileSync(target, out);
console.log('prompts:', Object.keys(personas).join(', '));

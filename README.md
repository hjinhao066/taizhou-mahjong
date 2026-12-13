# 台州椒江麻将 · Taizhou Jiaojiang Mahjong

多人在线的台州椒江麻将网页版，跑在 Cloudflare Workers + Durable Objects 上。
A multiplayer web version of Taizhou Jiaojiang Mahjong (a local variant from Zhejiang, China), running on Cloudflare Workers + Durable Objects.

- 在线试玩 / Play online: https://mahjong.jinhaohu.com
- 规则与算分 / Rules and scoring: [RULES.md](RULES.md)（中文）
- 大模型电脑 / LLM-driven bots: [AI.md](AI.md)
- 压测和费用 / Load test and cost: [LOADTEST.md](LOADTEST.md)
- 参与开发 / Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)

---

## 中文

### 这是什么

- 四人一桌，真人和电脑随意搭配，空位自动补规则电脑；邀请链接打开直接进房，也能观战。
- 完整实现椒江规则：16 张（默认）或 13 张、有赖子（得）或无赖子、花、胡数番数、封顶、连庄扔弹、庄闲结算（[RULES.md](RULES.md)）。
- 中英双语界面；手机横屏、平板、桌面都能玩。
- 可选大模型电脑（Claude、DeepSeek 等），房主输口令解锁，全站每天有花费上限；模型出错、超时都由规则机器人接手（[AI.md](AI.md)）。
- 账号可选：游客直接玩；注册后记积分和对局历史。
- 背景音乐是浏览器现场合成的原创小曲，不打包音频。

### 目录

| 路径 | 内容 |
|---|---|
| `src/engine/` | 规则引擎（纯 TypeScript，前后端共用）：牌、胡牌判定、胡数番数、结算、状态机、规则机器人、快捷语 |
| `src/server/` | Worker 入口、`Shard`（房间）、`Budget`（大模型每日花费）、`Accounts`（账号）三个 Durable Object，`ai/` 是大模型接入 |
| `src/client/` | 前端（原生 TS + DOM），`i18n.ts` 中英文案，`audio.ts` 音效和配音 |
| `design/` | 牌面 SVG（`tiles/`）、图片和字体（`assets/`）、牌桌样式（`mockup/table.css`），构建时拷进 `public/` |
| `prompts/` | 大模型的系统提示词和四种性格 |
| `test/` `e2e/` | vitest 单元测试、Playwright 端到端测试 |
| `loadtest/` | 压测脚本 |
| `scripts/` | 构建、部署前检查、配音生成、模型测速 |

`public/` 是构建产物，不进仓库。

### 本地运行

需要 Node.js 20 以上。

```bash
npm install
```

```bash
npm run dev
```

打开 http://localhost:8787 。本地不配任何密钥也能玩，电脑用规则机器人。

### 测试

```bash
npm test
```

```bash
npm run typecheck
```

端到端测试会自己起 `wrangler dev`，第一次要装浏览器：

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

### 部署到自己的 Cloudflare 账号

1. 登录：`npx wrangler login`。
2. 改 `wrangler.jsonc`：把 `routes` 里的 `mahjong.jinhaohu.com` 换成你自己的域名，或者删掉 `routes` 只用 `*.workers.dev`；按需改 `name`。
3. 可选的 secrets（不配也能跑，只是付费模型不可用）。逐个运行 `npx wrangler secret put <名字>`，按提示粘贴值：

   | 名字 | 用途 |
   |---|---|
   | `AI_PASSCODE` | 房主解锁付费大模型的口令 |
   | `ANTHROPIC_API_KEY` | Claude 系列模型 |
   | `OPENROUTER_API_KEY` | OpenRouter 上的模型（如 DeepSeek Flash） |

   本地开发要用时，写进项目根目录的 `.dev.vars`（已在 `.gitignore` 里，不要提交）。
4. 部署（会先构建，并检查 `public/` 是否完整）：

   ```bash
   npm run deploy
   ```

每日大模型花费上限在 `wrangler.jsonc` 的 `vars.DAILY_USD_CAP`（默认 2 美元）。

### 素材和许可

- **代码**：MIT 许可，见 [LICENSE](LICENSE)。
- **字体**：Yuji Boku、Ma Shan Zheng、Barlow Condensed 的子集，都是 SIL OFL 1.1，见 [design/assets/fonts/LICENSES.md](design/assets/fonts/LICENSES.md)。
- **图片**：头像、背景、表情由 AI 生成；牌面是从一张 AI 生成的牌图描成的矢量；Logo 和桌布花纹是原创矢量。记录见 [design/assets/ASSETS.md](design/assets/ASSETS.md)。这些素材随本仓库按 MIT 提供。
- **配音**：线上版的配音由付费 TTS 生成（中文：火山引擎豆包语音 seed-tts；英文：ElevenLabs）。两家条款对公开再分发生成的音频限制不明确，所以**配音文件不在仓库里**。没有配音时，游戏自动改用浏览器自带的朗读。想要真人配音，可以用你自己的账号生成：设置 `VOLC_TTS_API_KEY` 和/或 `ELEVENLABS_API_KEY` 环境变量，运行 `python3 scripts/gen-voice.py`（需要 ffmpeg），文件写到 `static/voice/`，并遵守各家条款。
- 本项目和任何商业麻将游戏没有关系；没有使用其他游戏的截图或素材。

---

## English

### What it is

- Four seats per table; mix humans and bots freely, and empty seats are filled with rule-based bots. Open an invite link to join a room directly, or watch as a spectator.
- Full Jiaojiang rules: 16-tile (default) or 13-tile hands, with or without wild tiles, flowers, points and doublings, cap, dealer streak bonus, and dealer/non-dealer settlement ([RULES.md](RULES.md), Chinese).
- Chinese and English UI. Works on phones (landscape), tablets and desktops.
- Optional LLM-driven bots (Claude, DeepSeek, etc.), unlocked by a host passcode, with a site-wide daily spend cap. On model errors or timeouts the rule-based bot takes over ([AI.md](AI.md)).
- Optional accounts: guests play right away; registered players get a score total and match history.
- Background music is an original tune synthesized in the browser; no audio files are bundled.

### Local development

Requires Node.js 20+.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:8787. No secrets are needed locally; bots use the rule-based engine.

### Tests

```bash
npm test
```

```bash
npm run typecheck
```

End-to-end tests start `wrangler dev` on their own. Install the browser once:

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

### Deploy to your own Cloudflare account

1. Log in: `npx wrangler login`.
2. Edit `wrangler.jsonc`: replace `mahjong.jinhaohu.com` under `routes` with your own domain, or delete `routes` to use `*.workers.dev`. Change `name` if you like.
3. Optional secrets (the game runs without them; paid models are just unavailable). Run `npx wrangler secret put <NAME>` for each and paste the value when prompted:

   | Name | Purpose |
   |---|---|
   | `AI_PASSCODE` | Passcode the room host enters to unlock paid LLM bots |
   | `ANTHROPIC_API_KEY` | Claude models |
   | `OPENROUTER_API_KEY` | Models on OpenRouter (e.g. DeepSeek Flash) |

   For local development, put them in `.dev.vars` at the project root (already git-ignored; never commit it).
4. Deploy (builds first and checks that `public/` is complete):

   ```bash
   npm run deploy
   ```

The daily LLM spend cap is `vars.DAILY_USD_CAP` in `wrangler.jsonc` (default USD 2).

### Assets and licenses

- **Code**: MIT, see [LICENSE](LICENSE).
- **Fonts**: subsets of Yuji Boku, Ma Shan Zheng and Barlow Condensed, all SIL OFL 1.1. See [design/assets/fonts/LICENSES.md](design/assets/fonts/LICENSES.md).
- **Images**: avatars, backgrounds and emotes are AI-generated; tile faces are vectors traced from an AI-generated tile image; the logo and table ornaments are original vector art. Details in [design/assets/ASSETS.md](design/assets/ASSETS.md). These assets are provided under MIT with this repository.
- **Voice lines**: the hosted game uses voice clips generated with paid TTS services (Chinese: Volcengine Doubao seed-tts; English: ElevenLabs). Their terms are unclear about public redistribution of generated audio, so **the voice files are not in this repository**. Without them the game falls back to the browser's built-in speech synthesis. To generate your own, set `VOLC_TTS_API_KEY` and/or `ELEVENLABS_API_KEY` and run `python3 scripts/gen-voice.py` (needs ffmpeg). Files go to `static/voice/`. Follow each provider's terms.
- This project is not affiliated with any commercial mahjong game and uses no screenshots or assets from other games.

<p align="center"><img src="design/assets/logo-en.svg" alt="Taizhou Mahjong" width="420"></p>

<p align="center"><b>Real-time multiplayer Taizhou Jiaojiang mahjong in the browser, on a single Cloudflare Durable Object.</b><br>
浏览器里就能打的台州椒江麻将，四人实时对战，跑在一个 Cloudflare Durable Object 上。</p>

<p align="center"><a href="https://mahjong.jinhaohu.com"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20online%20%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%8E%A9-mahjong.jinhaohu.com-C9A227?style=for-the-badge" alt="Play online / 在线试玩" height="44"></a></p>
<p align="center">🎬 <a href="https://github.com/hjinhao066/taizhou-mahjong/releases/download/v1.1.0/promo-en-16x9.mp4">Game trailer · English (1:30)</a> &nbsp;|&nbsp; <a href="https://github.com/hjinhao066/taizhou-mahjong/releases/download/v1.1.0/promo-zh-16x9.mp4">中文宣传片（1:21）</a></p>

<p align="center">
<img src="https://img.shields.io/badge/license-MIT-1E5E44" alt="MIT">
<img src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Durable%20Objects-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers + Durable Objects">
<img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
</p>

<p align="center"><img src="docs/table-desktop-en.webp" alt="Table, desktop, English" width="860"></p>
<p align="center">
<img src="docs/settle-desktop-en.webp" alt="Settlement" width="420">
<img src="docs/table-phone-zh.webp" alt="Phone, landscape, Chinese" width="420">
</p>

## Highlights · 亮点

| English | 中文 |
|---|---|
| **1,000 players (250 tables) on one Durable Object**: 0 failures, move latency p50 69 ms / p99 272 ms | **1 个 Durable Object 扛住 1000 人（250 桌）同时在打**：零失败，出牌延迟 p50 69ms / p99 272ms |
| **500 spectators on one table** see each update only 21 ms (p95) after the players | **500 人观战一桌**，比玩家晚 p95 21ms |
| Bots are a rule engine: no LLM calls, zero token cost. Optional LLM opponents (DeepSeek, Claude) with a daily spend cap | 电脑对手是规则程序，不调大模型、零 token 成本；可选接入大模型（DeepSeek / Claude）当对手，带每日花费上限 |
| Runs on the Cloudflare Workers **free plan** (the load tests above ran on it) | Cloudflare **免费计划**就能跑（上面的压测就是在免费计划上跑的） |
| Chinese and English; local Jiaojiang rules: wild tile (得), White Dragon as flower, 16- or 13-tile hands, no-wild variant; spectating, reconnect, accounts and stats | 中英双语；台州椒江地方规则：得（赖子）、白板当花、16 张 / 13 张、无赖子版；观战、断线重连、账号战绩 |
| Fair shuffle: `crypto.getRandomValues` + Fisher–Yates. 300,000 shuffles pass a chi-square uniformity test (z = −1.33) | 洗牌用 `crypto.getRandomValues`，30 万次洗牌卡方检验均匀（z = −1.33） |
| Visits and play time are counted anonymously; raw IP addresses are never stored | 匿名统计访问和游玩时长，不记录原始 IP |
| The host can pick "5 hands" before the game starts, and players are ranked by their total over the five hands. Each player's report can be shared anonymously as an image or copied as text | 房主可在开局前选择「五局赛」，按五局总分排名。个人战报可匿名分享成图片，也可以复制文字 |

Numbers come from [LOADTEST.md](LOADTEST.md) (run against the live site). 数据见 [LOADTEST.md](LOADTEST.md)（对线上实测）。

## Deploy your own · 部署一份自己的

```bash
git clone https://github.com/hjinhao066/taizhou-mahjong.git && cd taizhou-mahjong
```

```bash
npm install
```

```bash
npx wrangler login
```

Edit `wrangler.jsonc`: delete the `routes` line (or put your own domain there), then:
改 `wrangler.jsonc`：删掉 `routes` 那一行（或换成你自己的域名），然后：

```bash
npm run deploy
```

That's it: rule-based bots need no API keys. Optional secrets for LLM bots are listed below.
这样就能玩了：规则电脑不需要任何密钥。大模型电脑要配的 secrets 见下文。

## Docs · 文档

- Rules and scoring 规则与算分: [RULES.md](RULES.md)（中文）
- LLM bots 大模型电脑: [AI.md](AI.md)
- Load test and cost 压测和费用: [LOADTEST.md](LOADTEST.md)
- Contributing 参与开发: [CONTRIBUTING.md](CONTRIBUTING.md)

---

## English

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
- **Voice lines**: the hosted game uses voice clips generated with paid TTS services (Chinese: Volcengine Doubao seed-tts; English: ElevenLabs). Their terms are unclear about public redistribution of generated audio, so **the voice files are not in this repository**. Without them the game stays silent for voice lines (it never falls back to the browser's robotic speech synthesis). To generate your own, set `VOLC_TTS_API_KEY` and/or `ELEVENLABS_API_KEY` and run `python3 scripts/gen-voice.py` (needs ffmpeg). Files go to `static/voice/`. Follow each provider's terms.
- This project is not affiliated with any commercial mahjong game and uses no screenshots or assets from other games.

---

## 中文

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
- **配音**：线上版的配音由付费 TTS 生成（中文：火山引擎豆包语音 seed-tts；英文：ElevenLabs）。两家条款对公开再分发生成的音频限制不明确，所以**配音文件不在仓库里**。没有配音时语音不出声（不会改用浏览器自带的机器朗读）。想要真人配音，可以用你自己的账号生成：设置 `VOLC_TTS_API_KEY` 和/或 `ELEVENLABS_API_KEY` 环境变量，运行 `python3 scripts/gen-voice.py`（需要 ffmpeg），文件写到 `static/voice/`，并遵守各家条款。
- 本项目和任何商业麻将游戏没有关系；没有使用其他游戏的截图或素材。

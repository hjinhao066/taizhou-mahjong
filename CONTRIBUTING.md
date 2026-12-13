# 参与开发 / Contributing

## 中文

- 欢迎提 Issue 和 Pull Request。改规则或算分请先对照 [RULES.md](RULES.md)，并补测试。
- 提交前跑 `npm test` 和 `npm run typecheck`；动了界面再跑 `npm run e2e`。
- **密钥、令牌一律不进仓库。** 本地密钥放 `.dev.vars`（已忽略），线上用 `wrangler secret put`。
- 启用防漏钩子（需要先装 [gitleaks](https://github.com/gitleaks/gitleaks)）：

  ```bash
  git config core.hooksPath scripts/hooks
  ```

  提交前扫暂存区、推送前扫要推的提交，发现疑似密钥就拦下。不要用 `--no-verify` 绕过。
- 不要提交别人游戏的截图、图片或音频；新加字体必须是 OFL 等允许再分发的许可（见 `design/assets/fonts/LICENSES.md`）。
- **发版流程**：本地测完 → 提交 → 推送 GitHub → 从主工作区部署（`npm run deploy`）。维护者用 `scripts/publish.sh` 推送 GitHub。

## English

- Issues and pull requests are welcome. For rule or scoring changes, check [RULES.md](RULES.md) and add tests.
- Run `npm test` and `npm run typecheck` before committing; run `npm run e2e` for UI changes.
- **Never commit secrets or tokens.** Keep local secrets in `.dev.vars` (git-ignored); use `wrangler secret put` in production.
- Enable the leak-prevention hooks (requires [gitleaks](https://github.com/gitleaks/gitleaks)):

  ```bash
  git config core.hooksPath scripts/hooks
  ```

  They scan staged changes before each commit and outgoing commits before each push, and block anything that looks like a secret. Do not bypass them with `--no-verify`.
- Do not commit screenshots, images or audio from other games. New fonts must use a license that allows redistribution, such as OFL (see `design/assets/fonts/LICENSES.md`).
- **Release flow**: test locally → commit → push to GitHub → deploy from the main working tree (`npm run deploy`). The maintainer pushes to GitHub with `scripts/publish.sh`.

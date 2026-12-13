// 端到端：本地 wrangler dev（电脑快速出牌），手机横屏、竖屏、桌面三种尺寸各跑一遍。
// 跑：npm run e2e      线上：E2E_URL=https://mahjong.jinhaohu.com npm run e2e -- --project=desktop
import { defineConfig } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';

// 本机已有的 headless shell（版本对不上 Playwright 默认的也能用），没有就用 Playwright 自己装的
function localShell(): string | undefined {
  const dir = homedir() + '/Library/Caches/ms-playwright';
  if (!existsSync(dir)) return undefined;
  for (const d of readdirSync(dir).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    for (const arch of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64']) {
      const p = `${dir}/${d}/${arch}/chrome-headless-shell`;
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}
const executablePath = process.env.PW_CHROME || localShell();
const remote = process.env.E2E_URL;
// 几个 worktree 同时跑 e2e 时各用各的端口（reuseExistingServer 会连上别人的服务）
const PORT = Number(process.env.E2E_PORT) || 8788;

export default defineConfig({
  testDir: 'e2e',
  testMatch: /.*\.pw\.ts$/,
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: remote || `http://127.0.0.1:${PORT}`,
    launchOptions: executablePath ? { executablePath } : {},
    // 英文第一次进房间会弹牌面图例（-27）；别的用例默认关掉，图例自己的用例再清空
    storageState: { cookies: [], origins: [{ origin: remote ? new URL(remote).origin : `http://127.0.0.1:${PORT}`, localStorage: [{ name: 'mj-legend-off', value: '1' }] }] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone-landscape', use: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    { name: 'phone-portrait', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 820 } } },
  ],
  webServer: remote ? undefined : {
    // ADMIN_PASS / IP_SALT 是测试值，只给本地 e2e（线上用 wrangler secret，钥匙串里取）
    command: `npx wrangler dev --port ${PORT} --ip 127.0.0.1 --var FAST_BOTS:1 --var ADMIN_PASS:e2e-admin-pass --var IP_SALT:e2e-salt --persist-to .wrangler/e2e-state`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});

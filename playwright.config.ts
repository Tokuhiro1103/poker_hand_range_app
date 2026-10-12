import { defineConfig } from "@playwright/test";

// 既定は本番ビルド（next build → next start）に対して実行する。実際の配信形態に近く、
// 開発サーバーの HMR / Fast Refresh による画面の再構築でテストが不安定になることがない。
// 開発サーバーで確認したいときは `E2E_DEV=1 npm run e2e`。
const useDev = process.env.E2E_DEV === "1";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: useDev ? "npm run dev" : "npm run build && npm run start",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 240_000,
  },
});

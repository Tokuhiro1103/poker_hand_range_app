import bcrypt from "bcryptjs";
import { defineConfig } from "@playwright/test";
import {
  E2E_PASSWORD,
  E2E_PORT,
  E2E_SESSION_SECRET,
  E2E_USER,
} from "./e2e/constants";

// DATABASE_URL は .env.local から読む（ローカルの開発用 DB を使う。E2E のデータは e2euser のものだけ）
try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local がなくても、環境変数で DATABASE_URL が渡されていれば動く
}

// E2E は専用のポートで、本番ビルド（next build → next start）を自前で起動して実行する。
// ・自分の開発サーバー（3000番、自分のユーザー名・パスワード）と干渉しない
// ・開発サーバーの HMR / Fast Refresh による画面の再構築でテストが不安定にならない
// ログイン情報はテスト用サーバーにだけ渡す（.env.local の値は上書きされる）。
const passwordHash = Buffer.from(bcrypt.hashSync(E2E_PASSWORD, 4)).toString("base64");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: { baseURL: `http://localhost:${E2E_PORT}` },
  webServer: {
    command: `npm run build && npm run start -- -p ${E2E_PORT}`,
    url: `http://localhost:${E2E_PORT}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      APP_USERNAME: E2E_USER,
      APP_PASSWORD_HASH: passwordHash,
      SESSION_SECRET: E2E_SESSION_SECRET,
    },
  },
});

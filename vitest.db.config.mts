import { defineConfig, loadEnv } from "vite";

// 実 DB を使うテスト用（docker compose up -d が必要）。.env.local の DATABASE_URL を使う。
export default defineConfig(({ mode }) => ({
  resolve: { alias: { "@": import.meta.dirname + "/src" } },
  test: {
    include: ["src/**/*.db.test.ts"],
    env: loadEnv(mode, import.meta.dirname, ""),
  },
}));

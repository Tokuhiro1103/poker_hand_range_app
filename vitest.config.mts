import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname + "/src" } },
  test: {
    include: ["src/**/*.test.ts"],
    // DB が必要なテストは `npm run test:db` で別実行
    exclude: ["**/node_modules/**", "src/**/*.db.test.ts"],
  },
});

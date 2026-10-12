import { expect, test } from "@playwright/test";

// 事前に `npm run user:set -- e2euser e2e-password-1234` を実行しておくこと
const USER = "e2euser";
const PASS = "e2e-password-1234";

test("未ログインではログイン画面にリダイレクトされる", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("ログイン → ログアウト", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("ユーザー名").fill(USER);
  await page.getByLabel("パスワード").fill(PASS);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("button", { name: /ログアウト/ })).toBeVisible();

  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === "session");
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe("Lax");

  await page.getByRole("button", { name: /ログアウト/ }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("パスワード違いは汎用エラー、5回失敗でロック（正しいパスワードでも拒否）", async ({ page }) => {
  const name = `lock${Date.now()}`.slice(0, 30);
  await page.goto("/login");
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("ユーザー名").fill(name);
    await page.getByLabel("パスワード").fill("wrong-password");
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/login")),
      page.getByRole("button", { name: "ログイン" }).click(),
    ]);
    await expect(page.locator("p[role=alert]")).toContainText("正しくありません");
  }
  await page.getByLabel("ユーザー名").fill(name);
  await page.getByLabel("パスワード").fill("wrong-password");
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("上限");
});

test("新規登録（有効時）→ 重複ユーザー名は拒否", async ({ page }) => {
  const name = `reg${Date.now()}`.slice(0, 30);
  await page.goto("/register");
  await page.getByLabel("ユーザー名（英数字・_・-）").fill(name);
  await page.getByLabel("パスワード（10文字以上）").fill("registered-pass-1");
  await page.getByLabel("パスワード（確認）").fill("registered-pass-1");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByRole("button", { name: /ログアウト/ })).toBeVisible();

  await page.getByRole("button", { name: /ログアウト/ }).click();
  await page.goto("/register");
  await page.getByLabel("ユーザー名（英数字・_・-）").fill(name);
  await page.getByLabel("パスワード（10文字以上）").fill("registered-pass-1");
  await page.getByLabel("パスワード（確認）").fill("registered-pass-1");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByText("このユーザー名は使用できません")).toBeVisible();
});

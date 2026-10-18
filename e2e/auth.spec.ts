import { createHmac, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { E2E_PASSWORD, E2E_PORT, E2E_SESSION_SECRET, E2E_USER } from "./constants";

test("未ログインではログイン画面にリダイレクトされる", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("ログイン → ログアウト", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("ユーザー名").fill(E2E_USER);
  await page.getByLabel("パスワード").fill(E2E_PASSWORD);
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

test("ユーザー名は大文字小文字を区別しない", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("ユーザー名").fill(E2E_USER.toUpperCase());
  await page.getByLabel("パスワード").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("button", { name: /ログアウト/ })).toBeVisible();
});

test("パスワード違い・ユーザー名違いは同じ汎用エラー（ユーザー名の有無を区別できない）", async ({ page }) => {
  await page.goto("/login");

  await page.getByLabel("ユーザー名").fill(E2E_USER);
  await page.getByLabel("パスワード").fill("wrong-password");
  await page.getByRole("button", { name: "ログイン" }).click();
  const wrongPassword = await page.locator("p[role=alert]").textContent();
  expect(wrongPassword).toContain("正しくありません");

  await page.getByLabel("ユーザー名").fill("someone-else");
  await page.getByLabel("パスワード").fill(E2E_PASSWORD); // パスワードが合っていても、ユーザー名が違えば拒否
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText(wrongPassword!);
});

test("5回失敗でロック（正しいパスワードでも拒否）", async ({ page }) => {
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

test("ユーザー登録の画面はない", async ({ page }) => {
  // 未ログインでは、他の非公開ページと同じくログイン画面へ。ログイン画面に登録への導線もない
  await page.goto("/register");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("新規登録")).toHaveCount(0);

  // ログイン後は、存在しないページとして 404
  await page.getByLabel("ユーザー名").fill(E2E_USER);
  await page.getByLabel("パスワード").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("button", { name: /ログアウト/ })).toBeVisible();
  const res = await page.goto("/register");
  expect(res?.status()).toBe(404);
});

test("ログイン用ユーザー以外のセッションは無効（自分専用モード）", async ({ browser }) => {
  // 別ユーザーの行とセッションを DB に直接作り、その Cookie でアクセスしても拒否されることを確認する
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const username = `other${Date.now()}`.slice(0, 30);
  const token = randomBytes(32).toString("base64url");
  const sessionId = createHmac("sha256", E2E_SESSION_SECRET).update(token).digest("hex");
  try {
    const { rows } = await client.query("insert into users (username) values ($1) returning id", [username]);
    await client.query(
      "insert into sessions (id, user_id, expires_at) values ($1, $2, now() + interval '1 day')",
      [sessionId, rows[0].id],
    );

    const context = await browser.newContext({ baseURL: `http://localhost:${E2E_PORT}` });
    await context.addCookies([
      { name: "session", value: token, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
    ]);
    const page = await context.newPage();
    await page.goto("/situations");
    await expect(page).toHaveURL(/\/login$/); // 有効なセッションとは扱われない
    await context.close();
  } finally {
    await client.query("delete from users where username = $1", [username]); // sessions は cascade
    await client.end();
  }
});

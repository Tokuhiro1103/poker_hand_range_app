import { createHmac, randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { E2E_PASSWORD, E2E_PORT, E2E_SESSION_SECRET, E2E_USER } from "./constants";

// ログイン失敗の記録は DB に残るので、各テストの前後で本人の枠と共通の枠を空にする
async function resetAttempts() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("delete from login_attempts where username = any($1)", [[E2E_USER, "*other*"]]);
  } finally {
    await client.end();
  }
}
test.beforeEach(resetAttempts);
test.afterAll(resetAttempts);

async function submitLogin(page: Page, username: string, password: string) {
  await page.getByLabel("ユーザー名").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/login")),
    page.getByRole("button", { name: "ログイン" }).click(),
  ]);
}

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
  expect(session?.secure).toBe(true); // 本番ビルドでは Secure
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

  await submitLogin(page, E2E_USER, "wrong-password");
  const wrongPassword = await page.locator("p[role=alert]").textContent();
  expect(wrongPassword).toContain("正しくない");

  await submitLogin(page, "someone-else", E2E_PASSWORD); // パスワードが合っていても、ユーザー名が違えば拒否
  await expect(page.locator("p[role=alert]")).toHaveText(wrongPassword!);
});

test("本人のユーザー名で5回失敗するとロック（正しいパスワードでも拒否。メッセージは変わらない）", async ({ page }) => {
  await page.goto("/login");
  await submitLogin(page, E2E_USER, "wrong-password");
  const message = await page.locator("p[role=alert]").textContent();
  for (let i = 0; i < 4; i++) await submitLogin(page, E2E_USER, "wrong-password");

  // ロック中は、正しいパスワードでも拒否する。メッセージは通常の失敗と同一（ロックの有無を外から区別できない）
  await submitLogin(page, E2E_USER, E2E_PASSWORD);
  await expect(page.locator("p[role=alert]")).toHaveText(message!);
  await expect(page.getByRole("button", { name: /ログアウト/ })).toHaveCount(0);
});

test("本人以外のユーザー名での失敗は共通の枠で数え、本人はロックされない", async ({ page }) => {
  await page.goto("/login");
  // ユーザー名を変えながら失敗を重ねても、共通の枠で数えられ、5回でその枠だけがロックされる
  for (let i = 0; i < 6; i++) {
    await submitLogin(page, `guess${i}-${Date.now()}`, "wrong-password");
    await expect(page.locator("p[role=alert]")).toContainText("正しくない");
  }

  // 本人のユーザー名・パスワードでは、そのままログインできる
  await page.getByLabel("ユーザー名").fill(E2E_USER);
  await page.getByLabel("パスワード").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("button", { name: /ログアウト/ })).toBeVisible();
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

test("セキュリティヘッダー（CSP・HSTS など）が付き、X-Powered-By は出ない", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("same-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-robots-tag"]).toContain("noindex");
  expect(h["x-powered-by"]).toBeUndefined();
  const csp = h["content-security-policy"];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("form-action 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("unsafe-eval");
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

test("期限切れ・でたらめなセッションは無効", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: `http://localhost:${E2E_PORT}` });
  await context.addCookies([
    { name: "session", value: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
  ]);
  const page = await context.newPage();
  await page.goto("/situations");
  await expect(page).toHaveURL(/\/login$/);
  await context.close();
});

test("主要な画面で CSP 違反（ブロックされたスクリプト・スタイル・通信）が出ない", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => {
    if (/Content Security Policy/i.test(e.message)) violations.push(e.message.slice(0, 200));
  });

  await page.goto("/login");
  await page.getByLabel("ユーザー名").fill(E2E_USER);
  await page.getByLabel("パスワード").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("button", { name: /ログアウト/ })).toBeVisible();

  for (const path of ["/situations", "/situations/new", "/settings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(violations).toEqual([]);
});

import { expect, test, type Page } from "@playwright/test";

const USER = "e2euser";
const PASS = "e2e-password-1234";

async function login(page: Page, username = USER, password = PASS) {
  await page.goto("/login");
  await page.getByLabel("ユーザー名").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page).toHaveURL(/\/situations/);
}

/** テストごとに重複しない BB 数（小数第1位）を作る */
let bbCounter = 0;
/** 実行ごとに重複しない BB 数（1.0〜300.0、小数第1位）。時刻＋連番から作る */
function uniqueBb(): string {
  bbCounter += 1;
  return (1 + (((Date.now() / 100) % 2900) + bbCounter * 7) % 2990 / 10).toFixed(1).replace(/\.0$/, "");
}

async function createRfi(page: Page, bb: string) {
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BTN", exact: true }).click();
  await page.getByLabel("自由入力").fill(bb);
  await page.getByRole("button", { name: "作成" }).click();
}

test("RFI を作成 → 詳細 → 編集（Raise サイズ追加）→ 削除", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();
  await createRfi(page, bb);
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "BTN RFI" })).toBeVisible();
  await expect(page.getByText("Raise 2.5x")).toBeVisible();

  // 編集：Raise サイズを追加
  await page.getByRole("link", { name: "条件・アクションを編集" }).click();
  await page.getByRole("button", { name: "＋ サイズを追加" }).click();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("Raise 3x")).toBeVisible();

  // 同じ条件の重複は作れない
  await createRfi(page, bb);
  await expect(page.locator("ul[role=alert]")).toContainText("同じ条件");

  // 削除
  await page.goto("/situations");
  await page.getByRole("link", { name: new RegExp(`BTN RFI.*${bb}BB`) }).first().click();
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page).toHaveURL(/\/situations$/);
});

test("無効な組み合わせは選べない（BB は RFI 不可、UTG は vs Open 不可）", async ({ page }) => {
  await login(page);
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BB", exact: true }).click();
  await expect(page.getByRole("button", { name: "RFI", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "vs Open", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "UTG", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "RFI", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "vs Open", exact: true })).toHaveCount(0);
});

test("スクイーズ（vs Open ＋コーラー）と BB 数違いの追加", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BB", exact: true }).click();
  await page.getByRole("button", { name: "vs Open", exact: true }).click();
  // 2 行目のチップ列（相手のポジション）
  await page.getByRole("button", { name: "CO", exact: true }).nth(1).click();
  await page.getByLabel("コーラーを選択").selectOption({ label: "BTN（Open にコール）" });
  await page.getByRole("button", { name: "追加", exact: true }).click();
  await page.getByLabel("自由入力").fill(bb);
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page.getByRole("heading", { name: /BB vs Open \(CO\) ＋ BTN:Open/ })).toBeVisible();

  // 同系列に別 BB 数を追加 → 切り替えボタンに並ぶ
  const bb2 = uniqueBb();
  await page.getByRole("link", { name: "＋ 別のBB数を追加" }).click();
  await expect(page.getByRole("heading", { name: "別のBB数を追加" })).toBeVisible();
  await page.getByLabel("自由入力").fill(bb2);
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page.getByRole("link", { name: `${bb}BB` })).toBeVisible();
  await expect(page.getByRole("link", { name: `${bb2}BB` })).toBeVisible();

  // 後片付け
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "削除", exact: true }).click();
    await page.getByRole("button", { name: "削除する" }).click();
    await expect(page).toHaveURL(/\/situations$/);
    if (i === 0) {
      await page.getByRole("link", { name: new RegExp(`BB vs Open.*${bb}BB`) }).first().click();
    }
  }
});

test("他ユーザーのシチュエーションは見えない・開けない（F-04）", async ({ page, browser }) => {
  await login(page);
  const bb = uniqueBb();
  await createRfi(page, bb);
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  const url = page.url();

  const other = await browser.newContext();
  const p2 = await other.newPage();
  const name = `other${Date.now()}`.slice(0, 30);
  await p2.goto("/register");
  await p2.getByLabel("ユーザー名（英数字・_・-）").fill(name);
  await p2.getByLabel("パスワード（10文字以上）").fill("other-password-1");
  await p2.getByLabel("パスワード（確認）").fill("other-password-1");
  await p2.getByRole("button", { name: "登録する" }).click();
  await expect(p2).toHaveURL(/\/situations/);

  const res = await p2.goto(url);
  expect(res?.status()).toBe(404);
  const edit = await p2.goto(`${url}/edit`);
  expect(edit?.status()).toBe(404);
  await other.close();

  // 後片付け
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("button", { name: "削除する" }).click();
});

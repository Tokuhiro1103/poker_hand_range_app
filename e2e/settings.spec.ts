import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const USER = "e2euser";
const PASS = "e2e-password-1234";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("ユーザー名").fill(USER);
  await page.getByLabel("パスワード").fill(PASS);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page).toHaveURL(/\/situations/);
}

let bbCounter = 0;
function uniqueBb(): string {
  bbCounter += 1;
  return (1 + ((((Date.now() / 100) % 2900) + bbCounter * 7) % 2990) / 10).toFixed(1).replace(/\.0$/, "");
}

const cell = (page: Page, hand: string) => page.locator(`[data-hand="${hand}"]`);

async function deleteCurrent(page: Page) {
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page).toHaveURL(/\/situations$/);
}

test("エクスポート → 削除 → インポートで復元できる", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();

  // データを用意：BTN RFI ＋ 見本（AA）
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BTN", exact: true }).click();
  await page.getByLabel("自由入力").fill(bb);
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  await page.goto(`/situations/${id}/range/reference`);
  await page.waitForLoadState("networkidle");
  await cell(page, "AA").click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("保存しました")).toBeVisible();

  // エクスポート
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "JSON をダウンロード" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^range-notes-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  const json = JSON.parse(await readFile(path, "utf8"));
  expect(json.app).toBe("range-notes");
  const exported = json.situations.find((s: { stackBb: number }) => s.stackBb === Number(bb));
  expect(exported).toBeTruthy();
  expect(exported.ranges[0].cells.AA).toBeTruthy();
  expect(JSON.stringify(json)).not.toContain(id); // DB の id は含めない

  // 最終エクスポート日が表示され、促しは消える
  await expect(page.getByText(/最終エクスポート：/)).not.toContainText("まだありません");
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);

  // 削除
  await page.goto(`/situations/${id}`);
  await deleteCurrent(page);

  // インポート（復元）
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("インポートするファイル").setInputFiles(path);
  await page.getByRole("button", { name: "取り込む" }).click();
  // 他の既存データがあってもよい。削除した 1 件だけが新規になる
  await expect(page.getByTestId("import-result")).toContainText("新規 1 件");

  // 復元されている：一覧 → 詳細で見本のレンジが見える
  await page.goto("/situations");
  await page.getByRole("link", { name: new RegExp(`BTN RFI.*${bb}BB`) }).first().click();
  await expect(cell(page, "AA")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);

  // もう一度インポート → 既存はスキップされる
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("インポートするファイル").setInputFiles(path);
  await page.getByRole("button", { name: "取り込む" }).click();
  await expect(page.getByTestId("import-result")).toContainText("新規 0 件");

  // 後片付け
  await page.goto("/situations");
  await page.getByRole("link", { name: new RegExp(`BTN RFI.*${bb}BB`) }).first().click();
  await deleteCurrent(page);
});

test("不正なファイルは何も取り込まず、理由を表示する", async ({ page }) => {
  await login(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  // JSON でない
  await page.getByLabel("インポートするファイル").setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{ not json"),
  });
  await page.getByRole("button", { name: "取り込む" }).click();
  await expect(page.getByTestId("import-errors")).toContainText("JSON として読み込めません");

  // 形式は正しいが、状況として成立しない（BB の RFI）
  const bad = {
    app: "range-notes",
    version: 1,
    exportedAt: new Date().toISOString(),
    situations: [
      {
        gameType: "tournament",
        tableSize: 9,
        position: "BB",
        scenario: "rfi",
        villainPosition: null,
        callers: [],
        stackBb: 20,
        ante: false,
        actions: [{ type: "fold", size: null }],
        ranges: [],
      },
    ],
  };
  await page.getByLabel("インポートするファイル").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(bad)),
  });
  await page.getByRole("button", { name: "取り込む" }).click();
  await expect(page.getByTestId("import-errors")).toContainText("#1");
  await expect(page.getByTestId("import-result")).toHaveCount(0);
});

test("設定画面：ユーザー名の表示とログアウト", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "設定", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByText(USER).first()).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "ログアウト" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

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

const cell = (page: Page, hand: string, grid?: string) =>
  page.locator(grid ? `[data-grid="${grid}"] [data-hand="${hand}"]` : `[data-hand="${hand}"]`);

async function deleteCurrent(page: Page) {
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page).toHaveURL(/\/situations$/);
}

/** BTN RFI（Raise 2.5x と 3x）を作り、見本・マイレンジを用意して比較ページを開く */
async function setupCompare(page: Page): Promise<{ id: string; bb: string }> {
  const bb = uniqueBb();
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BTN", exact: true }).click();
  await page.getByLabel("自由入力").fill(bb);
  await page.getByRole("button", { name: "＋ サイズを追加" }).click(); // 3x
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;

  // 見本：AA / KK / QQ を Raise 2.5x
  await page.goto(`/situations/${id}/range/reference`);
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("1");
  for (const h of ["AA", "KK", "QQ"]) await cell(page, h).click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("保存しました")).toBeVisible();

  // マイレンジ：見本をコピー → KK を消す / JJ を Raise 2.5x / QQ を Raise 3x に
  await page.goto(`/situations/${id}/range/mine`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "見本をコピー" }).click();
  await page.keyboard.press("0");
  await cell(page, "KK").click();
  await page.keyboard.press("1");
  await cell(page, "JJ").click();
  await page.keyboard.press("2");
  await cell(page, "QQ").click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("保存しました")).toBeVisible();

  await page.goto(`/situations/${id}/compare`);
  return { id, bb };
}

test("比較：差分の種類・一致率・Raise 合算/サイズ別・一覧からのジャンプ", async ({ page }) => {
  await login(page);
  const { id } = await setupCompare(page);

  // Raise 合算（既定）：KK=足りない、JJ=入れすぎ。QQ（サイズ違いのみ）は一致
  // 一致率 = 100 − (6 + 6) / 1326 × 100 ≒ 99.1%
  await expect(page.getByTestId("match-rate")).toHaveText("99.1%");
  await expect(cell(page, "KK", "diff")).toHaveAttribute("aria-label", /KK：足りない（ズレ 100%）/);
  await expect(cell(page, "JJ", "diff")).toHaveAttribute("aria-label", /JJ：入れすぎ（ズレ 100%）/);
  await expect(cell(page, "QQ", "diff")).toHaveAttribute("aria-label", /QQ：一致/);
  await expect(cell(page, "AA", "diff")).toHaveAttribute("aria-label", /AA：一致/);
  const list = page.getByRole("region", { name: "差分のあるハンド" });
  await expect(list.getByRole("button", { name: /^(KK|JJ) / })).toHaveCount(2);

  // サイズ別：QQ も「アクション違い」になる。一致率 = 100 − 18/1326 × 100 ≒ 98.6%
  await page.getByRole("button", { name: "サイズ別" }).click();
  await expect(page.getByTestId("match-rate")).toHaveText("98.6%");
  await expect(cell(page, "QQ", "diff")).toHaveAttribute("aria-label", /QQ：アクション違い（ズレ 100%）/);

  // 一覧の行をクリック → ハンド詳細（見本・自分・差を並べて表示）
  await list.getByRole("button", { name: /^KK 足りない/ }).click();
  const detail = page.getByRole("region", { name: "KK の比較" });
  await expect(detail).toContainText("Raise 2.5x");
  await expect(detail).toContainText("100%");
  await expect(detail).toContainText("−100"); // 差
  await expect(page.getByTestId("verdict")).toHaveText("判定：足りない（ズレ 100%）");
  await expect(cell(page, "KK", "diff")).toHaveAttribute("aria-pressed", "true");

  // 並び順：ハンド順（AA→KK→QQ→JJ の強い順）
  await page.getByRole("button", { name: "ハンド順" }).click();
  const names = await list.getByRole("button", { name: /ズレ/ }).evaluateAll((els) =>
    els.map((e) => (e.getAttribute("aria-label") ?? "").split(" ")[0]),
  );
  expect(names).toEqual(["KK", "QQ", "JJ"]);

  // 後片付け
  await page.goto(`/situations/${id}`);
  await deleteCurrent(page);
});

test("比較：Raise 合算ではサイズ違いは一致、詳細表は常にサイズ別", async ({ page }) => {
  await login(page);
  const { id } = await setupCompare(page);
  await cell(page, "QQ", "diff").click();
  await expect(page.getByTestId("verdict")).toContainText("一致（Raise 合算。サイズ別では差があります）");
  const detail = page.getByRole("region", { name: "QQ の比較" });
  await expect(detail).toContainText("Raise 2.5x");
  await expect(detail).toContainText("Raise 3x");

  await page.goto(`/situations/${id}`);
  await deleteCurrent(page);
});

test("比較：見本またはマイレンジが未作成なら案内を表示する（F-59）", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BTN", exact: true }).click();
  await page.getByLabel("自由入力").fill(bb);
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;

  await page.getByRole("link", { name: "見本と比較" }).click();
  await expect(page.getByText("どちらもまだ作成されていません")).toBeVisible();
  await expect(page.getByRole("link", { name: "見本を作成" })).toBeVisible();
  await expect(page.getByRole("link", { name: "マイレンジを作成" })).toBeVisible();

  await page.goto(`/situations/${id}`);
  await deleteCurrent(page);
});

test.describe("スマホ幅 (375px)", () => {
  test.use({ viewport: { width: 375, height: 900 }, hasTouch: true, isMobile: true });

  test("タブで 見本 / マイレンジ / 差分 を切り替える", async ({ page }) => {
    await login(page);
    const { id } = await setupCompare(page);

    // 既定は差分タブ。見本・マイレンジのグリッドは非表示
    await expect(cell(page, "KK", "diff")).toBeVisible();
    await expect(cell(page, "KK", "reference")).toBeHidden();
    await page.getByRole("tab", { name: "見本" }).click();
    await expect(cell(page, "KK", "reference")).toBeVisible();
    await expect(cell(page, "KK", "diff")).toBeHidden();
    await page.getByRole("tab", { name: "マイレンジ" }).click();
    await expect(cell(page, "KK", "mine")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // 一覧の行から該当ハンドへジャンプ：差分タブへ戻り、セルが選択される
    await page.getByRole("button", { name: /^JJ 入れすぎ/ }).click();
    await expect(cell(page, "JJ", "diff")).toBeVisible();
    await expect(cell(page, "JJ", "diff")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("tab", { name: "差分" }).click();
    await page.screenshot({ path: "test-results/mobile-compare.png", fullPage: true });

    await page.goto(`/situations/${id}`);
    await deleteCurrent(page);
  });
});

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
/** 実行ごとに重複しない BB 数（1.0〜300.0、小数第1位）。時刻＋連番から作る */
function uniqueBb(): string {
  bbCounter += 1;
  return (1 + (((Date.now() / 100) % 2900) + bbCounter * 7) % 2990 / 10).toFixed(1).replace(/\.0$/, "");
}

const cell = (page: Page, hand: string) => page.locator(`[data-hand="${hand}"]`);

async function createRfi(page: Page, bb: string) {
  await page.goto("/situations/new");
  await page.getByRole("button", { name: "BTN", exact: true }).click();
  await page.getByLabel("自由入力").fill(bb);
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
}

async function deleteCurrent(page: Page) {
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page).toHaveURL(/\/situations$/);
}

async function dragAcross(page: Page, from: string, to: string) {
  const a = (await cell(page, from).boundingBox())!;
  const b = (await cell(page, to).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
  await page.mouse.up();
}

test("見本レンジ：タップ・ドラッグで塗る → Undo/Redo → 保存 → 再表示", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();
  await createRfi(page, bb);

  await page.getByRole("link", { name: "見本を作成" }).click();
  await expect(page).toHaveURL(/\/range\/reference$/);

  // タップ：1 セル
  await cell(page, "AA").click();
  await expect(cell(page, "AA")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);

  // ドラッグ：行を一気に塗る（AKs → ... → A2s は右上の同じ行）
  await dragAcross(page, "AKs", "A9s");
  for (const h of ["AKs", "AQs", "AJs", "ATs", "A9s"]) {
    await expect(cell(page, h)).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);
  }
  await expect(cell(page, "A8s")).not.toHaveAttribute("aria-label", /Raise/);

  // ドラッグ 1 回 = 1 操作：Ctrl+Z で行ごと戻る。AA は残る
  await page.keyboard.press("Control+z");
  await expect(cell(page, "AKs")).not.toHaveAttribute("aria-label", /Raise/);
  await expect(cell(page, "A9s")).not.toHaveAttribute("aria-label", /Raise/);
  await expect(cell(page, "AA")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);
  // やり直し
  await page.keyboard.press("Control+Shift+z");
  await expect(cell(page, "A9s")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);

  // 混合ブラシ：Raise 60%（残りは Fold）
  await page.getByText("混合ブラシ").click();
  await page.getByLabel("Raise 2.5x の頻度（%）").fill("60");
  await expect(page.getByText(/残り 40% は自動で Fold/)).toBeVisible();
  await cell(page, "KK").click();
  await expect(cell(page, "KK")).toHaveAttribute("aria-label", /Raise 2\.5x 60%.*Fold 40%/);

  // 消しゴム（Fold）：AA を消す
  await page.getByRole("button", { name: /Fold（消す）/ }).click();
  await cell(page, "AA").click();
  await expect(cell(page, "AA")).not.toHaveAttribute("aria-label", /Raise/);

  // 集計：AKs..A9s(4×5=20) + KK(6×0.6=3.6) = 23.6 combos
  await expect(page.getByText("23.6 combos").first()).toBeVisible();

  // 保存 → 閲覧画面に反映
  await expect(page.getByText("未保存の変更あり")).toBeVisible();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("保存しました")).toBeVisible();
  await page.getByRole("link", { name: "← 戻る" }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}\?range=reference/);
  await expect(cell(page, "KK")).toHaveAttribute("aria-label", /Raise 2\.5x 60%.*Fold 40%/);
  await expect(cell(page, "AA")).not.toHaveAttribute("aria-label", /Raise/);
  await expect(page.getByText("23.6 combos")).toBeVisible();

  // 閲覧：ホバーでハンド詳細
  await cell(page, "KK").hover();
  await expect(page.getByRole("region", { name: "KK の頻度" })).toContainText("60%");

  await page.goto("/situations");
  await page.getByRole("link", { name: new RegExp(`BTN RFI.*${bb}BB`) }).first().click();
  await deleteCurrent(page);
});

test("マイレンジ：見本をコピーして作成 → BB数追加でレンジも複製", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();
  await createRfi(page, bb);

  // 見本を作る
  await page.getByRole("link", { name: "見本を作成" }).click();
  await cell(page, "QQ").click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("保存しました")).toBeVisible();
  await page.getByRole("link", { name: "← 戻る" }).click();

  // マイレンジ：見本をコピー
  await page.getByRole("tab", { name: /マイレンジ/ }).click();
  await page.getByRole("button", { name: "見本をコピーして作成" }).click();
  await expect(cell(page, "QQ")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);

  // 別の BB 数を追加（レンジも複製）
  const bb2 = uniqueBb();
  await page.getByRole("link", { name: "＋ 別のBB数を追加" }).click();
  await expect(page.getByLabel("元のシチュエーションの見本・マイレンジも複製する")).toBeChecked();
  await page.getByLabel("自由入力").fill(bb2);
  await page.getByRole("button", { name: "作成" }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  await page.getByRole("tab", { name: /マイレンジ/ }).click();
  await expect(cell(page, "QQ")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);
  await page.getByRole("tab", { name: /見本/ }).click();
  await expect(cell(page, "QQ")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);

  // 後片付け
  await deleteCurrent(page);
  await page.getByRole("link", { name: new RegExp(`BTN RFI.*${bb}BB`) }).first().click();
  await deleteCurrent(page);
});

test("他ユーザーはレンジ編集画面を開けない（F-04）", async ({ page, browser }) => {
  await login(page);
  const bb = uniqueBb();
  await createRfi(page, bb);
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
  const res = await p2.goto(`${url}/range/reference`);
  expect(res?.status()).toBe(404);
  await other.close();

  await deleteCurrent(page);
});

test("使用中の Raise サイズを削除 → 移行先を選ぶと頻度が Fold に移る（F-23a）", async ({ page }) => {
  await login(page);
  const bb = uniqueBb();
  await createRfi(page, bb);
  await page.getByRole("link", { name: "見本を作成" }).click();
  await cell(page, "AA").click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("保存しました")).toBeVisible();
  await page.getByRole("link", { name: "← 戻る" }).click();
  await expect(cell(page, "AA")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);

  await page.getByRole("link", { name: "条件・アクションを編集" }).click();
  // 編集画面が表示されるのを待つ（遷移前の画面には Raise 行がなく、「0件」が先に成立してしまうため）
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByLabel("Raise サイズ 1")).toHaveCount(1);
  // ハイドレーション前のクリックは空振りするので、Raise 行が消えるまで再試行する
  await expect(async () => {
    if (await page.getByLabel("Raise サイズ 1").count()) {
      await page.getByRole("button", { name: "削除", exact: true }).click();
    }
    await expect(page.getByLabel("Raise サイズ 1")).toHaveCount(0, { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText("頻度の移行先を選んでください")).toBeVisible();
  await expect(page.getByText(/Raise 2\.5x（1ハンド）/)).toBeVisible();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page).toHaveURL(/\/situations\/[0-9a-f-]{36}$/);
  await expect(cell(page, "AA")).not.toHaveAttribute("aria-label", /Raise/);

  await deleteCurrent(page);
});

test.describe("スマホ幅 (375px)", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

  test("グリッドが操作可能なサイズで表示され、横スクロールしない", async ({ page }) => {
    await login(page);
    const bb = uniqueBb();
    await createRfi(page, bb);
    await page.getByRole("link", { name: "見本を作成" }).click();
    await expect(cell(page, "AA")).toBeVisible();

    const box = (await cell(page, "AA").boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    await cell(page, "AA").tap();
    await expect(cell(page, "AA")).toHaveAttribute("aria-label", /Raise 2\.5x 100%/);
    await page.screenshot({ path: "test-results/mobile-editor.png", fullPage: true });

    await page.getByRole("link", { name: "← 戻る" }).click();
    page.once("dialog", (d) => d.accept());
    await page.goto("/situations");
    await page.getByRole("link", { name: new RegExp(`BTN RFI.*${bb}BB`) }).first().click();
    await deleteCurrent(page);
  });
});

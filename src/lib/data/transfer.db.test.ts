import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { parseImport, type ExportFile } from "./export-format";
import { buildExport, importItems } from "./transfer";

// 実 DB（docker compose up -d）が必要。`npm run test:db` で実行する。
let userA: string;
let userB: string;

function file(): ExportFile {
  return {
    app: "range-notes",
    version: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    situations: [
      {
        gameType: "tournament",
        tableSize: 9,
        position: "BTN",
        scenario: "rfi",
        villainPosition: null,
        callers: [],
        stackBb: 20,
        ante: true,
        actions: [
          { type: "fold", size: null },
          { type: "call", size: null },
          { type: "raise", size: 2.2 },
          { type: "raise", size: 2.5 },
          { type: "allin", size: null },
        ],
        ranges: [
          { type: "reference", cells: { AA: { "3": 1000 }, KK: { "2": 500, "3": 300, "0": 200 }, "77": { "4": 1000 } } },
          { type: "mine", cells: { AA: { "2": 1000 } } },
        ],
      },
      {
        gameType: "tournament",
        tableSize: 9,
        position: "BB",
        scenario: "vs_open",
        villainPosition: "CO",
        callers: [{ position: "BTN", facing: "open" }],
        stackBb: 40.5,
        ante: false,
        actions: [
          { type: "fold", size: null },
          { type: "call", size: null },
          { type: "raise", size: 12 },
          { type: "allin", size: null },
        ],
        ranges: [{ type: "reference", cells: { QQ: { "1": 400, "2": 600 } } }],
      },
    ],
  };
}

function normalize(f: ExportFile) {
  return { ...f, exportedAt: "-" };
}

async function parsed(f: ExportFile) {
  const r = parseImport(JSON.stringify(f));
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.items;
}

beforeAll(async () => {
  const stamp = Date.now();
  const rows = await db
    .insert(schema.users)
    .values([
      { username: `xfer-a-${stamp}` },
      { username: `xfer-b-${stamp}` },
    ])
    .returning({ id: schema.users.id });
  userA = rows[0].id;
  userB = rows[1].id;
});

afterAll(async () => {
  await db.delete(schema.users).where(eq(schema.users.id, userA));
  await db.delete(schema.users).where(eq(schema.users.id, userB));
});

describe("export / import", () => {
  it("インポート → エクスポートで、元のデータと完全に一致する", async () => {
    const f = file();
    const summary = await db.transaction(async (tx) => importItems(tx, userA, await parsed(f), "skip"));
    expect(summary).toEqual({ created: 2, overwritten: 0, skipped: 0 });

    const out = await buildExport(db, userA);
    // 並び順はアプリ側の規則（ゲーム形式 → 人数 → BB数）。BB数の小さい順に並ぶ
    const expected = normalize({ ...f, situations: [f.situations[0], f.situations[1]] });
    expect(normalize(out)).toEqual(expected);
  });

  it("他のユーザーのデータはエクスポートに含まれない", async () => {
    expect((await buildExport(db, userB)).situations).toHaveLength(0);
  });

  it("スキップ：同条件があれば既存を残す", async () => {
    const f = file();
    f.situations[0].ranges = [{ type: "reference", cells: { "22": { "2": 1000 } } }];
    const summary = await db.transaction(async (tx) => importItems(tx, userA, await parsed(f), "skip"));
    expect(summary).toEqual({ created: 0, overwritten: 0, skipped: 2 });
    const out = await buildExport(db, userA);
    expect(out.situations[0].ranges.find((r) => r.type === "reference")!.cells.AA).toBeDefined();
  });

  it("上書き：同条件はファイルの内容に置き換わる。件数は増えない", async () => {
    const f = file();
    f.situations[0].ranges = [{ type: "reference", cells: { "22": { "2": 1000 } } }];
    const summary = await db.transaction(async (tx) => importItems(tx, userA, await parsed(f), "overwrite"));
    expect(summary).toEqual({ created: 0, overwritten: 2, skipped: 0 });
    const out = await buildExport(db, userA);
    expect(out.situations).toHaveLength(2);
    const s = out.situations.find((x) => x.position === "BTN")!;
    expect(s.ranges).toHaveLength(1);
    expect(Object.keys(s.ranges[0].cells)).toEqual(["22"]);
  });

  it("別ユーザーへもインポートでき、元のユーザーのデータは変わらない", async () => {
    const before = await buildExport(db, userA);
    await db.transaction(async (tx) => importItems(tx, userB, await parsed(file()), "skip"));
    expect((await buildExport(db, userB)).situations).toHaveLength(2);
    expect(normalize(await buildExport(db, userA))).toEqual(normalize(before));
  });

  it("途中で失敗したら全体を巻き戻す（トランザクション）", async () => {
    await db.delete(schema.situations).where(eq(schema.situations.userId, userB));
    const items = await parsed(file());
    // 2 件目の action 対応を壊して、途中で DB エラーを起こす
    items[1].ranges[0].cells.QQ = { "99": 1000 };
    await expect(db.transaction((tx) => importItems(tx, userB, items, "skip"))).rejects.toThrow();
    expect((await buildExport(db, userB)).situations).toHaveLength(0);
  });
});

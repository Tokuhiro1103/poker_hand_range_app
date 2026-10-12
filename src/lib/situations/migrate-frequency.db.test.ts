import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { migrateFrequency } from "./migrate-frequency";

// 実 DB（docker compose up -d）が必要。`npm run test:db` で実行する。
let userId: string;
let ids: { fold: string; r1: string; r2: string; rangeId: string };

async function cells() {
  const rows = await db.select().from(schema.rangeCells).where(eq(schema.rangeCells.rangeId, ids.rangeId));
  const by: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const name = r.actionId === ids.fold ? "fold" : r.actionId === ids.r1 ? "r1" : "r2";
    (by[r.hand] ??= {})[name] = r.frequency;
  }
  return by;
}

beforeAll(async () => {
  const [u] = await db
    .insert(schema.users)
    .values({ username: `dbtest-${Date.now()}`, passwordHash: "x" })
    .returning();
  userId = u.id;
  const [s] = await db
    .insert(schema.situations)
    .values({
      userId,
      tableSize: 9,
      position: "BTN",
      scenario: "rfi",
      stackBb: 20,
      uniqueKey: `dbtest-${Date.now()}`,
    })
    .returning();
  const acts = await db
    .insert(schema.actions)
    .values([
      { situationId: s.id, type: "fold", color: "#000", sortOrder: 0 },
      { situationId: s.id, type: "raise", size: 2, color: "#111", sortOrder: 1 },
      { situationId: s.id, type: "raise", size: 2.5, color: "#222", sortOrder: 2 },
    ])
    .returning();
  const [r] = await db.insert(schema.ranges).values({ situationId: s.id, type: "reference" }).returning();
  ids = { fold: acts[0].id, r1: acts[1].id, r2: acts[2].id, rangeId: r.id };

  await db.insert(schema.rangeCells).values([
    // AA: r1 100%（Fold 行なし）
    { rangeId: r.id, hand: "AA", actionId: ids.r1, frequency: 1000 },
    // KK: r1 40% + r2 60%
    { rangeId: r.id, hand: "KK", actionId: ids.r1, frequency: 400 },
    { rangeId: r.id, hand: "KK", actionId: ids.r2, frequency: 600 },
    // QQ: r1 30% + fold 70%
    { rangeId: r.id, hand: "QQ", actionId: ids.r1, frequency: 300 },
    { rangeId: r.id, hand: "QQ", actionId: ids.fold, frequency: 700 },
    // JJ: r2 のみ（影響を受けない）
    { rangeId: r.id, hand: "JJ", actionId: ids.r2, frequency: 500 },
    { rangeId: r.id, hand: "JJ", actionId: ids.fold, frequency: 500 },
  ]);
});

afterAll(async () => {
  await db.delete(schema.users).where(eq(schema.users.id, userId)); // cascade
});

describe("migrateFrequency", () => {
  it("別の Raise へ統合：頻度が加算され、元アクションのセルは消える", async () => {
    await db.transaction((tx) => migrateFrequency(tx, ids.r1, ids.r2));
    const c = await cells();
    expect(c.AA).toEqual({ r2: 1000 });
    expect(c.KK).toEqual({ r2: 1000 });
    expect(c.QQ).toEqual({ r2: 300, fold: 700 });
    expect(c.JJ).toEqual({ r2: 500, fold: 500 });
  });

  it("Fold へ移行：加算され、Fold 100% のみになったセルは保存しない", async () => {
    await db.transaction((tx) => migrateFrequency(tx, ids.r2, ids.fold));
    const c = await cells();
    expect(c.AA).toBeUndefined();
    expect(c.KK).toBeUndefined();
    expect(c.QQ).toBeUndefined();
    expect(c.JJ).toBeUndefined();
  });
});

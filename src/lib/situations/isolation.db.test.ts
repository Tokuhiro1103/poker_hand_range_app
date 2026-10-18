import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { buildExport } from "@/lib/data/transfer";
import { getRange } from "@/lib/range/queries";
import {
  getActionUsage,
  getSiblings,
  getSituation,
  listSituations,
  listStackBbValues,
} from "./queries";

// 実 DB（docker compose up -d）が必要。`npm run test:db` で実行する。
// 自分専用モードでも、全クエリが user_id で絞られていること（F-04）を保証する。
let userA: string;
let userB: string;
let situationId: string;

beforeAll(async () => {
  const stamp = Date.now();
  const users = await db
    .insert(schema.users)
    .values([{ username: `iso-a-${stamp}` }, { username: `iso-b-${stamp}` }])
    .returning({ id: schema.users.id });
  userA = users[0].id;
  userB = users[1].id;

  const [s] = await db
    .insert(schema.situations)
    .values({
      userId: userA,
      tableSize: 9,
      position: "BTN",
      scenario: "rfi",
      stackBb: 20,
      uniqueKey: `iso-${stamp}`,
    })
    .returning({ id: schema.situations.id });
  situationId = s.id;

  const [fold, raise] = await db
    .insert(schema.actions)
    .values([
      { situationId, type: "fold", color: "#000", sortOrder: 0 },
      { situationId, type: "raise", size: 2.5, color: "#111", sortOrder: 1 },
    ])
    .returning({ id: schema.actions.id });
  const [range] = await db
    .insert(schema.ranges)
    .values({ situationId, type: "reference" })
    .returning({ id: schema.ranges.id });
  await db.insert(schema.rangeCells).values([
    { rangeId: range.id, hand: "AA", actionId: raise.id, frequency: 1000 },
    { rangeId: range.id, hand: "KK", actionId: fold.id, frequency: 400 },
    { rangeId: range.id, hand: "KK", actionId: raise.id, frequency: 600 },
  ]);
});

afterAll(async () => {
  await db.delete(schema.users).where(eq(schema.users.id, userA));
  await db.delete(schema.users).where(eq(schema.users.id, userB));
});

describe("データの分離（他ユーザーのデータは一切返らない）", () => {
  it("持ち主本人には見える（対照）", async () => {
    const own = await getSituation(userA, situationId);
    expect(own?.situation.id).toBe(situationId);
    expect(own?.actions).toHaveLength(2);
    expect((await getRange(userA, situationId, "reference")).exists).toBe(true);
    expect(Object.keys((await getActionUsage(userA, situationId)))).toHaveLength(2);
    expect(await listSituations(userA, { gameType: "tournament" })).toHaveLength(1);
    expect(await listStackBbValues(userA, "tournament")).toEqual([20]);
  });

  it("他ユーザーには、シチュエーションもアクションも見えない", async () => {
    expect(await getSituation(userB, situationId)).toBeNull();
    expect(await listSituations(userB, { gameType: "tournament" })).toEqual([]);
    expect(await listStackBbValues(userB, "tournament")).toEqual([]);
  });

  it("他ユーザーには、レンジ（セル）もアクション使用状況も見えない", async () => {
    const r = await getRange(userB, situationId, "reference");
    expect(r.exists).toBe(false);
    expect(r.cells).toEqual({});
    expect(await getActionUsage(userB, situationId)).toEqual({});
  });

  it("他ユーザーの条件で同系列を探しても、本人のデータは混ざらない", async () => {
    const own = (await getSituation(userA, situationId))!.situation;
    expect(await getSiblings(userB, own)).toEqual([]);
  });

  it("エクスポートに他ユーザーのデータは含まれない", async () => {
    expect((await buildExport(db, userB)).situations).toEqual([]);
    expect((await buildExport(db, userA)).situations).toHaveLength(1);
  });
});

"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { sanitizeCells } from "@/lib/range/sanitize";

export type RangeResult = { ok: true } | { ok: false; error: string };

const typeSchema = z.enum(["reference", "mine"]);
const idSchema = z.string().uuid();
const cellsSchema = z.record(z.string(), z.record(z.string(), z.number()));

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 所有者チェックつきでアクション一覧を取る。他人のシチュエーションなら null。 */
async function loadActions(tx: Tx, userId: string, situationId: string) {
  const [s] = await tx
    .select({ id: schema.situations.id })
    .from(schema.situations)
    .where(and(eq(schema.situations.id, situationId), eq(schema.situations.userId, userId)))
    .limit(1);
  if (!s) return null;
  return tx.select().from(schema.actions).where(eq(schema.actions.situationId, situationId));
}

/** Range 行を用意して返す（なければ作成）。 */
async function ensureRange(tx: Tx, situationId: string, type: "reference" | "mine") {
  const [row] = await tx
    .insert(schema.ranges)
    .values({ situationId, type })
    .onConflictDoUpdate({
      target: [schema.ranges.situationId, schema.ranges.type],
      set: { updatedAt: new Date() },
    })
    .returning({ id: schema.ranges.id });
  return row.id;
}

/** レンジ保存。そのレンジのセルを全置換する（F-31）。 */
export async function saveRange(
  situationId: string,
  rangeType: string,
  rawCells: unknown,
): Promise<RangeResult> {
  const user = await requireUser();
  const t = typeSchema.safeParse(rangeType);
  const sid = idSchema.safeParse(situationId);
  const c = cellsSchema.safeParse(rawCells);
  if (!t.success || !sid.success || !c.success) return { ok: false, error: "入力が不正です" };

  const result = await db.transaction(async (tx): Promise<RangeResult> => {
    const actions = await loadActions(tx, user.id, sid.data);
    if (!actions) return { ok: false, error: "シチュエーションが見つかりません" };
    const fold = actions.find((a) => a.type === "fold");
    if (!fold) throw new Error("fold action is missing");

    const checked = sanitizeCells(c.data, new Set(actions.map((a) => a.id)), fold.id);
    if (!checked.ok) return { ok: false, error: checked.error };

    const rangeId = await ensureRange(tx, sid.data, t.data);
    await tx.delete(schema.rangeCells).where(eq(schema.rangeCells.rangeId, rangeId));
    const rows = Object.entries(checked.cells).flatMap(([hand, cell]) =>
      Object.entries(cell).map(([actionId, frequency]) => ({ rangeId, hand, actionId, frequency })),
    );
    if (rows.length > 0) await tx.insert(schema.rangeCells).values(rows);
    return { ok: true };
  });

  if (result.ok) revalidatePath(`/situations/${sid.data}`);
  return result;
}

/** 同一シチュエーション内で、見本をマイレンジの土台としてコピーする（F-28 (1)）。既存のマイレンジは上書き。 */
export async function copyReferenceToMine(situationId: string): Promise<RangeResult> {
  const user = await requireUser();
  const sid = idSchema.safeParse(situationId);
  if (!sid.success) return { ok: false, error: "入力が不正です" };

  const result = await db.transaction(async (tx): Promise<RangeResult> => {
    const actions = await loadActions(tx, user.id, sid.data);
    if (!actions) return { ok: false, error: "シチュエーションが見つかりません" };

    const [ref] = await tx
      .select({ id: schema.ranges.id })
      .from(schema.ranges)
      .where(and(eq(schema.ranges.situationId, sid.data), eq(schema.ranges.type, "reference")))
      .limit(1);
    if (!ref) return { ok: false, error: "見本レンジがありません" };

    const mineId = await ensureRange(tx, sid.data, "mine");
    await tx.delete(schema.rangeCells).where(eq(schema.rangeCells.rangeId, mineId));
    await tx.execute(sql`
      insert into range_cells (range_id, hand, action_id, frequency)
      select ${mineId}::uuid, hand, action_id, frequency
      from range_cells where range_id = ${ref.id}::uuid
    `);
    return { ok: true };
  });

  if (result.ok) revalidatePath(`/situations/${sid.data}`);
  return result;
}

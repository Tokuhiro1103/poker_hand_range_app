import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CellFreq } from "@/lib/poker/types";

export type RangeType = "reference" | "mine";

export function parseRangeType(v: unknown): RangeType | null {
  return v === "reference" || v === "mine" ? v : null;
}

export interface RangeSnapshot {
  exists: boolean;
  updatedAt: Date | null;
  /** ハンド → アクション頻度。Fold 100% のハンドは含まれない */
  cells: Record<string, CellFreq>;
}

/** レンジを取得する。シチュエーションの所有者チェックを含む（F-04）。 */
export async function getRange(
  userId: string,
  situationId: string,
  type: RangeType,
): Promise<RangeSnapshot> {
  const [range] = await db
    .select({ id: schema.ranges.id, updatedAt: schema.ranges.updatedAt })
    .from(schema.ranges)
    .innerJoin(schema.situations, eq(schema.situations.id, schema.ranges.situationId))
    .where(
      and(
        eq(schema.ranges.situationId, situationId),
        eq(schema.ranges.type, type),
        eq(schema.situations.userId, userId),
      ),
    )
    .limit(1);
  if (!range) return { exists: false, updatedAt: null, cells: {} };

  const rows = await db
    .select({
      hand: schema.rangeCells.hand,
      actionId: schema.rangeCells.actionId,
      frequency: schema.rangeCells.frequency,
    })
    .from(schema.rangeCells)
    .where(eq(schema.rangeCells.rangeId, range.id));

  const cells: Record<string, CellFreq> = {};
  for (const r of rows) (cells[r.hand] ??= {})[r.actionId] = r.frequency;
  return { exists: true, updatedAt: range.updatedAt, cells };
}

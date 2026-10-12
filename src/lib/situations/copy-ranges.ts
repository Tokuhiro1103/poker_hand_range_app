import { eq } from "drizzle-orm";
import type { db } from "@/db";
import * as schema from "@/db/schema";

interface ActionLike {
  id: string;
  type: string;
  size: number | null;
}

/**
 * 複製元のアクション id → 複製先のアクション id の対応表（F-28 (2)）。
 * 種類とサイズが一致するものに対応させ、対応先がないアクションの頻度は Fold に寄せる。
 */
export function mapActions(src: ActionLike[], dst: ActionLike[]): Map<string, string> {
  const dstFold = dst.find((a) => a.type === "fold");
  if (!dstFold) throw new Error("destination has no fold action");
  const key = (a: ActionLike) => `${a.type}:${a.size ?? ""}`;
  const byKey = new Map(dst.map((a) => [key(a), a.id]));
  return new Map(src.map((a) => [a.id, byKey.get(key(a)) ?? dstFold.id]));
}

type Tx = Pick<typeof db, "select" | "insert">;

/** 複製元シチュエーションの見本・マイレンジを、複製先へコピーする（所有者チェックは呼び出し側で済ませる）。 */
export async function copyRanges(
  tx: Tx,
  sourceSituationId: string,
  destSituationId: string,
  sourceActions: ActionLike[],
  destActions: ActionLike[],
): Promise<void> {
  const ranges = await tx
    .select()
    .from(schema.ranges)
    .where(eq(schema.ranges.situationId, sourceSituationId));
  if (ranges.length === 0) return;

  const map = mapActions(sourceActions, destActions);
  const foldId = destActions.find((a) => a.type === "fold")!.id;

  for (const range of ranges) {
    const [created] = await tx
      .insert(schema.ranges)
      .values({ situationId: destSituationId, type: range.type })
      .returning({ id: schema.ranges.id });

    const cells = await tx
      .select()
      .from(schema.rangeCells)
      .where(eq(schema.rangeCells.rangeId, range.id));

    // 同じ移行先に複数のアクションが寄る場合は頻度を合算する
    const merged = new Map<string, number>();
    for (const c of cells) {
      const to = map.get(c.actionId);
      if (!to) continue;
      const k = `${c.hand}|${to}`;
      merged.set(k, (merged.get(k) ?? 0) + c.frequency);
    }
    // Fold 100% のみになったハンドは保存しない
    const byHand = new Map<string, { actionId: string; frequency: number }[]>();
    for (const [k, frequency] of merged) {
      const [hand, actionId] = k.split("|");
      (byHand.get(hand) ?? byHand.set(hand, []).get(hand)!).push({ actionId, frequency });
    }
    const rows = [...byHand.entries()]
      .filter(([, list]) => list.some((e) => e.actionId !== foldId))
      .flatMap(([hand, list]) =>
        list.map((e) => ({ rangeId: created.id, hand, actionId: e.actionId, frequency: e.frequency })),
      );
    if (rows.length > 0) await tx.insert(schema.rangeCells).values(rows);
  }
}

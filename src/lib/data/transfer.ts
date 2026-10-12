import { and, asc, eq, inArray } from "drizzle-orm";
import type { db } from "@/db";
import * as schema from "@/db/schema";
import {
  EXPORT_APP,
  EXPORT_VERSION,
  type ExportFile,
  type ImportItem,
} from "./export-format";
import { FOLD_COLOR, layoutActions } from "@/lib/situations/layout-actions";

type Executor = Pick<typeof db, "select" | "insert" | "delete">;

/** 自分の全シチュエーション・レンジをエクスポート用の形にまとめる（F-60）。他ユーザーのデータは含まない。 */
export async function buildExport(tx: Executor, userId: string): Promise<ExportFile> {
  const situations = await tx
    .select()
    .from(schema.situations)
    .where(eq(schema.situations.userId, userId))
    .orderBy(
      asc(schema.situations.gameType),
      asc(schema.situations.tableSize),
      asc(schema.situations.stackBb),
      asc(schema.situations.createdAt),
    );
  const ids = situations.map((s) => s.id);

  const actions = ids.length
    ? await tx
        .select()
        .from(schema.actions)
        .where(inArray(schema.actions.situationId, ids))
        .orderBy(asc(schema.actions.sortOrder))
    : [];
  const ranges = ids.length
    ? await tx.select().from(schema.ranges).where(inArray(schema.ranges.situationId, ids))
    : [];
  const cells = ranges.length
    ? await tx
        .select()
        .from(schema.rangeCells)
        .where(
          inArray(
            schema.rangeCells.rangeId,
            ranges.map((r) => r.id),
          ),
        )
    : [];

  const cellsByRange = new Map<string, typeof cells>();
  for (const c of cells) (cellsByRange.get(c.rangeId) ?? cellsByRange.set(c.rangeId, []).get(c.rangeId)!).push(c);

  return {
    app: EXPORT_APP,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    situations: situations.map((s) => {
      const acts = actions.filter((a) => a.situationId === s.id);
      const indexOf = new Map(acts.map((a, i) => [a.id, i]));
      return {
        gameType: s.gameType,
        tableSize: s.tableSize as 6 | 8 | 9,
        position: s.position,
        scenario: s.scenario,
        villainPosition: s.villainPosition,
        callers: s.callers,
        stackBb: s.stackBb,
        ante: s.ante,
        actions: acts.map((a) => ({ type: a.type, size: a.size })),
        ranges: ranges
          .filter((r) => r.situationId === s.id)
          .map((r) => {
            const byHand: Record<string, Record<string, number>> = {};
            for (const c of cellsByRange.get(r.id) ?? []) {
              const idx = indexOf.get(c.actionId);
              if (idx === undefined) continue;
              (byHand[c.hand] ??= {})[String(idx)] = c.frequency;
            }
            return { type: r.type, cells: byHand };
          }),
      };
    }),
  };
}

export type ImportMode = "skip" | "overwrite";

export interface ImportSummary {
  created: number;
  overwritten: number;
  skipped: number;
}

const CELL_CHUNK = 3000;

/** 検証済みの項目を取り込む。呼び出し側でトランザクションを張ること（途中失敗で全体を巻き戻す）。 */
export async function importItems(
  tx: Executor,
  userId: string,
  items: ImportItem[],
  mode: ImportMode,
): Promise<ImportSummary> {
  const summary: ImportSummary = { created: 0, overwritten: 0, skipped: 0 };
  if (items.length === 0) return summary;

  const existing = await tx
    .select({ id: schema.situations.id, uniqueKey: schema.situations.uniqueKey })
    .from(schema.situations)
    .where(
      and(
        eq(schema.situations.userId, userId),
        inArray(
          schema.situations.uniqueKey,
          items.map((i) => i.uniqueKey),
        ),
      ),
    );
  const existingByKey = new Map(existing.map((e) => [e.uniqueKey, e.id]));

  for (const item of items) {
    const existingId = existingByKey.get(item.uniqueKey);
    if (existingId) {
      if (mode === "skip") {
        summary.skipped += 1;
        continue;
      }
      // 上書き：同条件のシチュエーションを削除して入れ直す（アクション・レンジは cascade で消える）
      await tx
        .delete(schema.situations)
        .where(and(eq(schema.situations.id, existingId), eq(schema.situations.userId, userId)));
      summary.overwritten += 1;
    } else {
      summary.created += 1;
    }

    const [row] = await tx
      .insert(schema.situations)
      .values({
        userId,
        gameType: item.gameType,
        tableSize: item.tableSize,
        position: item.position,
        scenario: item.scenario,
        villainPosition: item.villainPosition,
        callers: item.callers,
        stackBb: item.stackBb,
        ante: item.ante,
        uniqueKey: item.uniqueKey,
      })
      .returning({ id: schema.situations.id });

    // 並び順・色はこのアプリの規則で振り直す。元の index → 新しい action id の対応を作る
    const laid = layoutActions(item.actions);
    const inserted = await tx
      .insert(schema.actions)
      .values([
        { situationId: row.id, type: "fold" as const, size: null, color: FOLD_COLOR, sortOrder: 0 },
        ...laid.map((a) => ({
          situationId: row.id,
          type: a.type,
          size: a.size,
          color: a.color,
          sortOrder: a.sortOrder,
        })),
      ])
      .returning({ id: schema.actions.id, sortOrder: schema.actions.sortOrder });
    const idBySort = new Map(inserted.map((a) => [a.sortOrder, a.id]));
    const idByOrig = new Map<number, string>([[item.foldIndex, idBySort.get(0)!]]);
    for (const a of laid) idByOrig.set(a.origIndex, idBySort.get(a.sortOrder)!);

    for (const range of item.ranges) {
      const [r] = await tx
        .insert(schema.ranges)
        .values({ situationId: row.id, type: range.type })
        .returning({ id: schema.ranges.id });
      const rows = Object.entries(range.cells).flatMap(([hand, cell]) =>
        Object.entries(cell).map(([origIdx, frequency]) => ({
          rangeId: r.id,
          hand,
          actionId: idByOrig.get(Number(origIdx))!,
          frequency,
        })),
      );
      for (let i = 0; i < rows.length; i += CELL_CHUNK) {
        await tx.insert(schema.rangeCells).values(rows.slice(i, i + CELL_CHUNK));
      }
    }
  }
  return summary;
}

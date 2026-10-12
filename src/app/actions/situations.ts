"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { colorsFor, sortActionItems } from "@/lib/poker/actions-config";
import { FOLD_COLOR, layoutActions } from "@/lib/situations/layout-actions";
import { copyRanges } from "@/lib/situations/copy-ranges";
import { migrateFrequency } from "@/lib/situations/migrate-frequency";
import { buildUniqueKey, normalizeCallers } from "@/lib/poker/situation";
import {
  checkSituationInput,
  roundBb,
  situationInputSchema,
  type SituationFormInput,
} from "@/lib/situations/schema";

export type SaveResult = { ok: true; id: string } | { ok: false; errors: string[] };

const DUPLICATE_MESSAGE = "同じ条件のシチュエーションが既にあります";

function parse(raw: unknown): { input: SituationFormInput } | { errors: string[] } {
  const parsed = situationInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: parsed.error.issues.map((i) => i.message) };
  }
  const input = {
    ...parsed.data,
    stackBb: roundBb(parsed.data.stackBb),
    callers: normalizeCallers(parsed.data.tableSize, parsed.data.callers),
    actions: parsed.data.actions.map((a) => ({
      ...a,
      size: a.size === null ? null : Math.round(a.size * 100) / 100,
    })),
  };
  const errors = checkSituationInput(input);
  return errors.length ? { errors } : { input };
}

function uniqueKeyOf(input: SituationFormInput): string {
  return buildUniqueKey(input.gameType, input, input.stackBb, input.ante);
}

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string; cause?: { code?: string } })?.code
    ?? (e as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

export async function createSituation(raw: unknown): Promise<SaveResult> {
  const user = await requireUser();
  const p = parse(raw);
  if ("errors" in p) return { ok: false, errors: p.errors };
  const { input } = p;

  try {
    const id = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.situations)
        .values({
          userId: user.id,
          gameType: input.gameType,
          tableSize: input.tableSize,
          position: input.position,
          scenario: input.scenario,
          villainPosition: input.villainPosition,
          callers: input.callers,
          stackBb: input.stackBb,
          ante: input.ante,
          uniqueKey: uniqueKeyOf(input),
        })
        .returning({ id: schema.situations.id });

      const created = await tx
        .insert(schema.actions)
        .values([
          { situationId: row.id, type: "fold", size: null, color: FOLD_COLOR, sortOrder: 0 },
          ...layoutActions(input.actions).map((a) => ({
            situationId: row.id,
            type: a.type,
            size: a.size,
            color: a.color,
            sortOrder: a.sortOrder,
          })),
        ])
        .returning();

      if (input.copyRangesFrom) {
        // 複製元は自分のものだけ（F-04）
        const [source] = await tx
          .select({ id: schema.situations.id })
          .from(schema.situations)
          .where(
            and(
              eq(schema.situations.id, input.copyRangesFrom),
              eq(schema.situations.userId, user.id),
            ),
          )
          .limit(1);
        if (source) {
          const sourceActions = await tx
            .select()
            .from(schema.actions)
            .where(eq(schema.actions.situationId, source.id));
          await copyRanges(tx, source.id, row.id, sourceActions, created);
        }
      }
      return row.id;
    });
    revalidatePath("/situations");
    return { ok: true, id };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, errors: [DUPLICATE_MESSAGE] };
    throw e;
  }
}

export async function updateSituation(id: string, raw: unknown): Promise<SaveResult> {
  const user = await requireUser();
  const p = parse(raw);
  if ("errors" in p) return { ok: false, errors: p.errors };
  const { input } = p;

  try {
    const result = await db.transaction(async (tx): Promise<SaveResult> => {
      const [current] = await tx
        .select({ id: schema.situations.id })
        .from(schema.situations)
        .where(and(eq(schema.situations.id, id), eq(schema.situations.userId, user.id)))
        .for("update")
        .limit(1);
      if (!current) return { ok: false, errors: ["シチュエーションが見つかりません"] };

      const existing = await tx
        .select()
        .from(schema.actions)
        .where(eq(schema.actions.situationId, id));
      const fold = existing.find((a) => a.type === "fold");
      if (!fold) throw new Error("fold action is missing");
      const existingById = new Map(existing.map((a) => [a.id, a]));

      // 入力側のアクションを分類（既存 id は自分のものだけ受け付ける）
      const kept = input.actions.filter((a) => a.id && existingById.has(a.id));
      const added = input.actions.filter((a) => !a.id || !existingById.has(a.id));
      const keptIds = new Set(kept.map((a) => a.id!));
      const removed = existing.filter((a) => a.type !== "fold" && !keptIds.has(a.id));

      // 既存アクションの種類は変更できない
      for (const a of kept) {
        if (existingById.get(a.id!)!.type !== a.type) {
          return { ok: false, errors: ["既存アクションの種類は変更できません"] };
        }
      }

      // 削除するアクションの使用状況を確認し、使用中なら移行先を必須にする（F-23a）
      for (const r of removed) {
        const [{ n }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(schema.rangeCells)
          .where(eq(schema.rangeCells.actionId, r.id));
        if (n === 0) continue;
        const target = input.migrations[r.id];
        const validTarget = target === "fold" || (target && keptIds.has(target));
        if (!validTarget) {
          return { ok: false, errors: ["使用中のアクションを削除するには、頻度の移行先を選んでください"] };
        }
        await migrateFrequency(tx, r.id, target === "fold" ? fold.id : target);
      }
      if (removed.length > 0) {
        await tx.delete(schema.actions).where(
          inArray(
            schema.actions.id,
            removed.map((r) => r.id),
          ),
        );
      }

      await tx
        .update(schema.situations)
        .set({
          gameType: input.gameType,
          tableSize: input.tableSize,
          position: input.position,
          scenario: input.scenario,
          villainPosition: input.villainPosition,
          callers: input.callers,
          stackBb: input.stackBb,
          ante: input.ante,
          uniqueKey: uniqueKeyOf(input),
          updatedAt: new Date(),
        })
        .where(eq(schema.situations.id, id));

      // 新規追加 → 全体の並び順・色を振り直し
      const insertedIds: string[] = [];
      for (const a of added) {
        const [row] = await tx
          .insert(schema.actions)
          .values({ situationId: id, type: a.type, size: a.size, color: "#000000", sortOrder: 0 })
          .returning({ id: schema.actions.id });
        insertedIds.push(row.id);
      }
      const all = [
        ...kept.map((a) => ({ id: a.id!, type: a.type, size: a.size })),
        ...added.map((a, i) => ({ id: insertedIds[i], type: a.type, size: a.size })),
      ];
      const sorted = sortActionItems(all);
      const colors = colorsFor(sorted);
      for (let i = 0; i < sorted.length; i++) {
        await tx
          .update(schema.actions)
          .set({ size: sorted[i].size, color: colors[i], sortOrder: i + 1 })
          .where(eq(schema.actions.id, sorted[i].id));
      }
      return { ok: true, id };
    });
    if (result.ok) {
      revalidatePath("/situations");
      revalidatePath(`/situations/${id}`);
    }
    return result;
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, errors: [DUPLICATE_MESSAGE] };
    throw e;
  }
}

export async function deleteSituation(id: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const deleted = await db
    .delete(schema.situations)
    .where(and(eq(schema.situations.id, id), eq(schema.situations.userId, user.id)))
    .returning({ id: schema.situations.id });
  revalidatePath("/situations");
  return { ok: deleted.length > 0 };
}

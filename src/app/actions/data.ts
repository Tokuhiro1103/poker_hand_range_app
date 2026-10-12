"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { parseImport } from "@/lib/data/export-format";
import { buildExport, importItems, type ImportSummary } from "@/lib/data/transfer";

export type ExportResult = { filename: string; json: string; count: number };

/**
 * 自分のデータを JSON にして返す。クライアントがファイルとして保存する。
 * 更新系（最終エクスポート日の記録）を伴うため、GET ではなく Server Action で行う（CSRF 対策）。
 */
export async function exportData(): Promise<ExportResult> {
  const user = await requireUser();
  const data = await buildExport(db, user.id);
  await db
    .update(schema.users)
    .set({ lastExportedAt: new Date() })
    .where(eq(schema.users.id, user.id));
  revalidatePath("/settings");
  const date = data.exportedAt.slice(0, 10);
  return {
    filename: `range-notes-${date}.json`,
    json: JSON.stringify(data, null, 2),
    count: data.situations.length,
  };
}

export type ImportResult =
  | ({ ok: true } & ImportSummary)
  | { ok: false; errors: string[] };

const modeSchema = z.enum(["skip", "overwrite"]);

/** エクスポートした JSON を取り込む（F-61）。Zod で検証し、1 件でも不正なら全体を拒否する。 */
export async function importData(text: string, mode: string): Promise<ImportResult> {
  const user = await requireUser();
  const m = modeSchema.safeParse(mode);
  if (!m.success || typeof text !== "string") return { ok: false, errors: ["入力が不正です"] };

  const parsed = parseImport(text);
  if (!parsed.ok) return parsed;

  const summary = await db.transaction((tx) => importItems(tx, user.id, parsed.items, m.data));
  revalidatePath("/situations");
  return { ok: true, ...summary };
}

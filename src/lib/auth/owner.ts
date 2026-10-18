import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * 自分専用モードのユーザー行を用意して id を返す。
 * データの持ち主（user_id）を結びつけるための行で、無ければ初回ログイン時に作る。
 * ユーザー名が同じなら既存の行（とそのデータ）をそのまま使う。
 */
export async function ensureOwnerUser(username: string): Promise<string> {
  const [created] = await db
    .insert(schema.users)
    .values({ username })
    .onConflictDoNothing({ target: schema.users.username })
    .returning({ id: schema.users.id });
  if (created) return created.id;

  const [existing] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.username, username))
    .limit(1);
  return existing.id;
}

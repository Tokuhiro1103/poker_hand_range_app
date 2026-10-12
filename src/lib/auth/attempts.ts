import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { LOCK_WINDOW_MS, MAX_FAILED_ATTEMPTS } from "./schemas";

/** 直近15分の失敗回数が上限に達していればロック中（F-06）。存在しないユーザー名も同様に数える。 */
export async function isLocked(username: string): Promise<boolean> {
  const since = new Date(Date.now() - LOCK_WINDOW_MS);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.loginAttempts)
    .where(
      and(
        eq(schema.loginAttempts.username, username),
        eq(schema.loginAttempts.succeeded, false),
        gte(schema.loginAttempts.attemptedAt, since),
      ),
    );
  return (row?.n ?? 0) >= MAX_FAILED_ATTEMPTS;
}

export async function recordAttempt(username: string, succeeded: boolean): Promise<void> {
  await db.insert(schema.loginAttempts).values({ username, succeeded });
  // ロック判定に使う期間より十分古い記録は不要なので削除する
  await db
    .delete(schema.loginAttempts)
    .where(lt(schema.loginAttempts.attemptedAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  if (succeeded) {
    // 成功したら失敗カウントをリセット
    await db
      .delete(schema.loginAttempts)
      .where(
        and(
          eq(schema.loginAttempts.username, username),
          eq(schema.loginAttempts.succeeded, false),
        ),
      );
  }
}

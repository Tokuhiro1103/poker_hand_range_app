/**
 * 管理用スクリプト。ユーザーの作成、またはパスワードのリセットを行う（F-07）。
 *
 *   npm run user:set -- <username> <password>
 *
 * 既存ユーザー名ならパスワードを更新して全セッションを失効させ、
 * 新規ユーザー名なら作成する。ログイン失敗のロックも解除する。
 * 本番DBに対して実行するときは DATABASE_URL を本番の値にして実行すること。
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { hashPassword } from "../src/lib/auth/password";
import { passwordSchema, usernameSchema } from "../src/lib/auth/schemas";

async function main() {
  const [rawName, rawPassword] = process.argv.slice(2);
  if (!rawName || !rawPassword) {
    console.error("usage: npm run user:set -- <username> <password>");
    process.exit(1);
  }
  const name = usernameSchema.safeParse(rawName);
  const pass = passwordSchema.safeParse(rawPassword);
  if (!name.success || !pass.success) {
    const issues = [...(name.error?.issues ?? []), ...(pass.error?.issues ?? [])];
    for (const i of issues) console.error(`- ${i.message}`);
    process.exit(1);
  }
  const username = name.data;
  const passwordHash = await hashPassword(pass.data);

  const [existing] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.username, username))
    .limit(1);

  if (existing) {
    await db.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, existing.id));
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, existing.id));
    console.log(`updated password: ${username} (sessions revoked)`);
  } else {
    await db.insert(schema.users).values({ username, passwordHash });
    console.log(`created user: ${username}`);
  }
  await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.username, username));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

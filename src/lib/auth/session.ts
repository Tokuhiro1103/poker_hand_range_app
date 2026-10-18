import { createHmac, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, lt } from "drizzle-orm";
import { db, schema } from "@/db";

import { getOwnerConfig } from "./config";
import { SESSION_COOKIE } from "./cookie-name";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s === "change-me") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET is not configured");
    }
  }
  return s ?? "dev-fallback-secret";
}

/** DB には HMAC(secret, token) だけを保存する。DB が漏れても Cookie のトークンは復元できない。 */
function sessionId(token: string): string {
  return createHmac("sha256", secret()).update(token).digest("hex");
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  // 期限切れのセッションを掃除する（ログインのたびに自分の分だけ）
  await db
    .delete(schema.sessions)
    .where(and(eq(schema.sessions.userId, userId), lt(schema.sessions.expiresAt, new Date())));
  await db.insert(schema.sessions).values({
    id: sessionId(token),
    userId,
    expiresAt,
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sessionId(token)));
  }
  store.delete(SESSION_COOKIE);
}

export interface CurrentUser {
  id: string;
  username: string;
}

/** 現在のユーザー（未ログインなら null）。同一リクエスト内ではキャッシュされる。 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({ id: schema.users.id, username: schema.users.username })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(
      and(
        eq(schema.sessions.id, sessionId(token)),
        gt(schema.sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  // 自分専用モード：ログイン情報（APP_USERNAME）のユーザー以外のセッションは受け付けない
  if (getOwnerConfig()?.username !== row.username) return null;
  return row;
});

/** 認証必須のページ・アクションで使う。未ログインなら /login へ。以降のクエリは必ずこの user.id で絞る（F-04）。 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isLocked, recordAttempt } from "@/lib/auth/attempts";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { isRegistrationEnabled, loginSchema, registerSchema } from "@/lib/auth/schemas";
import { createSession, destroySession } from "@/lib/auth/session";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

const GENERIC_LOGIN_ERROR = "ユーザー名またはパスワードが正しくありません";

export async function login(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: GENERIC_LOGIN_ERROR };
  const { username, password } = parsed.data;

  if (await isLocked(username)) {
    return { error: "ログイン試行回数の上限に達しました。15分後にもう一度お試しください" };
  }

  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.username, username))
    .limit(1);

  const ok = user ? await verifyPassword(password, user.passwordHash) : await verifyAgainstDummy(password);
  await recordAttempt(username, ok && !!user);
  if (!ok || !user) return { error: GENERIC_LOGIN_ERROR };

  await createSession(user.id);
  redirect("/");
}

export async function register(
  _prev: FormState | undefined,
  formData: FormData,
): Promise<FormState> {
  if (!isRegistrationEnabled()) return { error: "新規登録は無効です" };

  const parsed = registerSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { fieldErrors };
  }
  const { username, password } = parsed.data;

  const passwordHash = await hashPassword(password);
  const inserted = await db
    .insert(schema.users)
    .values({ username, passwordHash })
    .onConflictDoNothing({ target: schema.users.username })
    .returning({ id: schema.users.id });
  if (inserted.length === 0) {
    return { fieldErrors: { username: ["このユーザー名は使用できません"] } };
  }

  await createSession(inserted[0].id);
  redirect("/");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

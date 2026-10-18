"use server";

import { redirect } from "next/navigation";
import { isLocked, recordAttempt } from "@/lib/auth/attempts";
import { getOwnerConfig } from "@/lib/auth/config";
import { ensureOwnerUser } from "@/lib/auth/owner";
import { verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { loginSchema } from "@/lib/auth/schemas";
import { createSession, destroySession } from "@/lib/auth/session";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

const GENERIC_LOGIN_ERROR = "ユーザー名またはパスワードが正しくありません";

/** 自分専用モード：環境変数のユーザー名・パスワード（ハッシュ）と照合する。 */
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

  const owner = getOwnerConfig();
  if (!owner) {
    return {
      error: "ログインが設定されていません。環境変数 APP_USERNAME と APP_PASSWORD_HASH を設定してください",
    };
  }

  // ユーザー名が違う場合も同程度の時間をかけて、応答時間でユーザー名を推測されないようにする
  const isOwner = username === owner.username;
  const passwordOk = isOwner
    ? await verifyPassword(password, owner.passwordHash)
    : await verifyAgainstDummy(password);
  const ok = isOwner && passwordOk;

  await recordAttempt(username, ok);
  if (!ok) return { error: GENERIC_LOGIN_ERROR };

  const userId = await ensureOwnerUser(owner.username);
  await createSession(userId);
  redirect("/");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

"use server";

import { redirect } from "next/navigation";
import { isLocked, recordAttempt } from "@/lib/auth/attempts";
import { attemptKey, getOwnerConfig } from "@/lib/auth/config";
import { ensureOwnerUser } from "@/lib/auth/owner";
import { verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { loginSchema } from "@/lib/auth/schemas";
import { createSession, destroySession } from "@/lib/auth/session";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

/**
 * ログイン失敗のメッセージは、原因（ユーザー名違い・パスワード違い・試行回数の上限）によらず常に同じ文言にする。
 * 文言や応答時間が違うと、ユーザー名が存在するかどうかを外から推測できてしまうため。
 */
const LOGIN_FAILED =
  "ユーザー名またはパスワードが正しくないか、ログイン試行回数の上限に達しています。しばらく（15分ほど）待ってからもう一度お試しください";

/** 自分専用モード：環境変数のユーザー名・パスワード（ハッシュ）と照合する。 */
export async function login(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: LOGIN_FAILED };
  const { username, password } = parsed.data;

  const owner = getOwnerConfig();
  if (!owner) {
    return {
      error: "ログインが設定されていません。環境変数 APP_USERNAME と APP_PASSWORD_HASH を設定してください",
    };
  }

  // 失敗の回数は、本人のユーザー名と、それ以外（共通の枠）に分けて数える。
  const key = attemptKey(username, owner);
  const locked = await isLocked(key);

  // どの場合も bcrypt の照合をちょうど 1 回行う（ロック中・ユーザー名違いでも）。応答時間でユーザー名を推測されないようにする
  const isOwner = username === owner.username;
  const passwordOk = isOwner
    ? await verifyPassword(password, owner.passwordHash)
    : await verifyAgainstDummy(password);
  const ok = isOwner && passwordOk && !locked; // ロック中は、正しいパスワードでも拒否する

  // ロック中は記録を増やさない（記録は上限までで頭打ちになり、DB が際限なく増えない）
  if (!locked) await recordAttempt(key, ok);
  if (!ok) return { error: LOGIN_FAILED };

  const userId = await ensureOwnerUser(owner.username);
  await createSession(userId);
  redirect("/");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

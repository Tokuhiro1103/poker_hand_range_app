import { decodeHashFromEnv } from "./password";
import { usernameSchema } from "./schemas";

/**
 * 自分専用モードのログイン情報。環境変数で持つ。
 *   APP_USERNAME       ユーザー名（大文字小文字は区別しない）
 *   APP_PASSWORD_HASH  パスワードの bcrypt ハッシュを base64 にしたもの（npm run hash-password で作る）
 * どちらかが未設定・不正ならログインできない（null）。
 */
export interface OwnerConfig {
  username: string;
  passwordHash: string;
}

/** 本人以外のユーザー名での失敗をまとめて数える枠。ユーザー名を変えながらの総当たりでも、計算量・記録量が増え続けない */
export const OTHER_ATTEMPT_KEY = "*other*";

/** ログイン失敗を数えるキー。本人のユーザー名ならそのまま、それ以外は共通の枠（OTHER_ATTEMPT_KEY）。 */
export function attemptKey(username: string, owner: OwnerConfig): string {
  return username === owner.username ? username : OTHER_ATTEMPT_KEY;
}

export function getOwnerConfig(env: NodeJS.ProcessEnv = process.env): OwnerConfig | null {
  const rawUser = env.APP_USERNAME;
  const rawHash = env.APP_PASSWORD_HASH;
  if (!rawUser || !rawHash) return null;
  const username = usernameSchema.safeParse(rawUser);
  if (!username.success) return null;
  const passwordHash = decodeHashFromEnv(rawHash);
  if (!passwordHash) return null;
  return { username: username.data, passwordHash };
}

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

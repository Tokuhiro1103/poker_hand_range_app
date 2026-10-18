import bcrypt from "bcryptjs";

const COST = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** ユーザーが存在しない場合も同程度の時間を使い、応答時間でユーザー有無を推測されないようにする。 */
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", COST);
export function verifyAgainstDummy(password: string): Promise<boolean> {
  return bcrypt.compare(password, DUMMY_HASH);
}

// bcrypt のハッシュは `$` を含み、.env ファイルで変数展開されて壊れやすい。
// 環境変数には base64 に包んだ 1 行の文字列で渡す（.env.local にも Vercel にもそのまま貼れる）。
const BCRYPT_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function encodeHashForEnv(hash: string): string {
  return Buffer.from(hash, "utf8").toString("base64");
}

/** 環境変数の値（base64）から bcrypt ハッシュを取り出す。形式が不正なら null。 */
export function decodeHashFromEnv(value: string): string | null {
  const hash = Buffer.from(value.trim(), "base64").toString("utf8");
  return BCRYPT_PATTERN.test(hash) ? hash : null;
}

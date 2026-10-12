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

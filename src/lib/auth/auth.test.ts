import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { OTHER_ATTEMPT_KEY, attemptKey, getOwnerConfig } from "./config";
import { decodeHashFromEnv, encodeHashForEnv } from "./password";

// テストでは低コストでハッシュする（本番は cost 12）
const HASH = bcrypt.hashSync("correct-horse-battery", 4);
const ENCODED = encodeHashForEnv(HASH);

describe("パスワードハッシュの環境変数表現（base64）", () => {
  it("往復できる。`$` を含まず、.env にそのまま書ける", () => {
    expect(ENCODED).not.toContain("$");
    expect(ENCODED).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(decodeHashFromEnv(ENCODED)).toBe(HASH);
    expect(bcrypt.compareSync("correct-horse-battery", decodeHashFromEnv(ENCODED)!)).toBe(true);
    expect(bcrypt.compareSync("wrong", decodeHashFromEnv(ENCODED)!)).toBe(false);
  });

  it("前後の空白・改行は無視する", () => {
    expect(decodeHashFromEnv(`  ${ENCODED}\n`)).toBe(HASH);
  });

  it("bcrypt でないもの・壊れたものは拒否する（平文のパスワードを置いた場合も）", () => {
    expect(decodeHashFromEnv("")).toBeNull();
    expect(decodeHashFromEnv("my-plain-password")).toBeNull();
    expect(decodeHashFromEnv(Buffer.from("my-plain-password").toString("base64"))).toBeNull();
    // 生の bcrypt（base64 に包んでいない）も拒否する
    expect(decodeHashFromEnv(HASH)).toBeNull();
    // 1 文字欠けた
    expect(decodeHashFromEnv(encodeHashForEnv(HASH.slice(0, -1)))).toBeNull();
  });
});

describe("getOwnerConfig（自分専用ログインの設定）", () => {
  const env = (o: Record<string, string | undefined>) => o as NodeJS.ProcessEnv;

  it("正しい設定を読める。ユーザー名は小文字に正規化する", () => {
    const c = getOwnerConfig(env({ APP_USERNAME: "Toku", APP_PASSWORD_HASH: ENCODED }));
    expect(c).toEqual({ username: "toku", passwordHash: HASH });
  });

  it("どちらかが未設定なら null（ログインできない）", () => {
    expect(getOwnerConfig(env({}))).toBeNull();
    expect(getOwnerConfig(env({ APP_USERNAME: "toku" }))).toBeNull();
    expect(getOwnerConfig(env({ APP_PASSWORD_HASH: ENCODED }))).toBeNull();
    expect(getOwnerConfig(env({ APP_USERNAME: "", APP_PASSWORD_HASH: ENCODED }))).toBeNull();
  });

  it("ユーザー名の形式やハッシュが不正なら null", () => {
    expect(getOwnerConfig(env({ APP_USERNAME: "a", APP_PASSWORD_HASH: ENCODED }))).toBeNull();
    expect(getOwnerConfig(env({ APP_USERNAME: "to ku", APP_PASSWORD_HASH: ENCODED }))).toBeNull();
    expect(getOwnerConfig(env({ APP_USERNAME: "toku", APP_PASSWORD_HASH: "plain-text" }))).toBeNull();
  });
});

describe("ログイン失敗を数える枠（attemptKey）", () => {
  const owner = { username: "toku", passwordHash: HASH };

  it("本人のユーザー名はそのまま、それ以外はすべて共通の枠にまとまる", () => {
    expect(attemptKey("toku", owner)).toBe("toku");
    expect(attemptKey("someone", owner)).toBe(OTHER_ATTEMPT_KEY);
    expect(attemptKey("another", owner)).toBe(OTHER_ATTEMPT_KEY);
    expect(attemptKey("a".repeat(64), owner)).toBe(OTHER_ATTEMPT_KEY);
  });

  it("共通の枠のキーは、ユーザー名として使えない文字を含む（本人のユーザー名と衝突しない）", () => {
    expect(OTHER_ATTEMPT_KEY).toMatch(/[*]/);
  });
});

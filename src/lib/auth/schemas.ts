import { z } from "zod";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;

/** ユーザー名は大文字小文字を区別しない（小文字に正規化して保存・照合する） */
export const usernameSchema = z
  .string()
  .trim()
  .min(3, "ユーザー名は3文字以上で入力してください")
  .max(32, "ユーザー名は32文字以内で入力してください")
  .regex(/^[a-zA-Z0-9_-]+$/, "ユーザー名は英数字・_・- のみ使えます")
  .transform((v) => v.toLowerCase());

export const passwordSchema = z
  .string()
  .min(10, "パスワードは10文字以上で入力してください")
  .max(128, "パスワードは128文字以内で入力してください");

export const registerSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    passwordConfirm: z.string(),
  })
  .refine((v) => v.password === v.passwordConfirm, {
    path: ["passwordConfirm"],
    message: "パスワードが一致しません",
  });

/** ログインでは形式エラーの詳細を返さない（存在有無の推測を避けるため） */
export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});

export function isRegistrationEnabled(): boolean {
  return process.env.ALLOW_REGISTRATION === "true";
}

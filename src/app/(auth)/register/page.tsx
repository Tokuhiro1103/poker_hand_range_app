import Link from "next/link";
import { notFound } from "next/navigation";
import { register } from "@/app/actions/auth";
import { isRegistrationEnabled } from "@/lib/auth/schemas";
import { AuthForm } from "../auth-form";

export const metadata = { title: "新規登録 | Range Notes" };

// ALLOW_REGISTRATION をビルド時ではなくリクエスト時に評価する
export const dynamic = "force-dynamic";

export default function RegisterPage() {
  if (!isRegistrationEnabled()) notFound();

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold">新規登録</h1>
      <AuthForm
        action={register}
        submitLabel="登録する"
        fields={[
          { name: "username", label: "ユーザー名（英数字・_・-）", type: "text", autoComplete: "username" },
          {
            name: "password",
            label: "パスワード（10文字以上）",
            type: "password",
            autoComplete: "new-password",
          },
          {
            name: "passwordConfirm",
            label: "パスワード（確認）",
            type: "password",
            autoComplete: "new-password",
          },
        ]}
      />
      <Link href="/login" className="text-sm text-muted underline underline-offset-4">
        ログインに戻る
      </Link>
    </div>
  );
}

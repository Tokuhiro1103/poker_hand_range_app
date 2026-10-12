import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "@/app/actions/auth";
import { isRegistrationEnabled } from "@/lib/auth/schemas";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthForm } from "../auth-form";

export const metadata = { title: "ログイン | Range Notes" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold">ログイン</h1>
      <AuthForm
        action={login}
        submitLabel="ログイン"
        fields={[
          { name: "username", label: "ユーザー名", type: "text", autoComplete: "username" },
          {
            name: "password",
            label: "パスワード",
            type: "password",
            autoComplete: "current-password",
          },
        ]}
      />
      {isRegistrationEnabled() && (
        <Link href="/register" className="text-sm text-muted underline underline-offset-4">
          新規登録はこちら
        </Link>
      )}
    </div>
  );
}

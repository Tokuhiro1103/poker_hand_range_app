import { eq, sql } from "drizzle-orm";
import { logout } from "@/app/actions/auth";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { backupReminder } from "@/lib/data/export-format";
import { DataTransfer } from "./data-transfer";

export const metadata = { title: "設定 | Range Notes" };

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function SettingsPage() {
  const user = await requireUser();

  const [[row], [{ n }]] = await Promise.all([
    db
      .select({ lastExportedAt: schema.users.lastExportedAt })
      .from(schema.users)
      .where(eq(schema.users.id, user.id)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.situations)
      .where(eq(schema.situations.userId, user.id)),
  ]);

  const last = row?.lastExportedAt ?? null;
  const reminder = backupReminder(last, n > 0);

  return (
    <>
      <h1 className="text-xl font-semibold">設定</h1>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium text-muted">アカウント</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            ユーザー名：<span className="font-medium">{user.username}</span>
          </p>
          <form action={logout}>
            <button className="h-10 rounded-lg border border-line px-4 text-sm hover:border-accent/60">
              ログアウト
            </button>
          </form>
        </div>
        <p className="text-xs text-muted">
          パスワードの変更は、環境変数 APP_PASSWORD_HASH を作り直して行います（README の「パスワードを変えるとき」参照）。
        </p>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium text-muted">データのバックアップ</h2>
        <p className="text-sm">
          シチュエーション {n} 件
          <span className="mx-2 text-muted">·</span>
          最終エクスポート：
          {last ? (
            <time dateTime={last.toISOString()}>{dateFormat.format(last)}</time>
          ) : (
            <span className="text-muted">まだありません</span>
          )}
        </p>
        {reminder.show && (
          <p
            role="status"
            data-testid="backup-reminder"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200"
          >
            {reminder.days === null
              ? "まだバックアップを取っていません。エクスポートして保管しておくことをおすすめします。"
              : `前回のエクスポートから ${reminder.days} 日経過しています。バックアップを取りましょう。`}
          </p>
        )}
        <DataTransfer />
      </section>
    </>
  );
}

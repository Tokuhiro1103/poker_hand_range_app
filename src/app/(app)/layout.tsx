import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
          <nav className="flex items-center gap-5 text-sm">
            <Link href="/situations" className="font-semibold tracking-wide text-accent">
              Range Notes
            </Link>
            <Link href="/situations" className="text-muted hover:text-ink">
              シチュエーション
            </Link>
            <Link href="/settings" className="text-muted hover:text-ink">
              設定
            </Link>
          </nav>
          <form action={logout} className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">{user.username}</span>
            <button className="h-9 rounded-lg border border-line px-3 text-muted hover:text-ink">
              ログアウト
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        {children}
      </main>
    </>
  );
}

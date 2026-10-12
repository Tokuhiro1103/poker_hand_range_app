import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <p className="text-sm tracking-widest text-accent">404</p>
      <h1 className="text-lg font-semibold">ページが見つかりません</h1>
      <p className="text-sm text-muted">URL が正しくないか、データが削除された可能性があります。</p>
      <Link
        href="/situations"
        className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink"
      >
        シチュエーション一覧へ
      </Link>
    </main>
  );
}

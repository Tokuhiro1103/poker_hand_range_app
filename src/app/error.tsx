"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-lg font-semibold">エラーが発生しました</h1>
      <p className="text-sm text-muted">
        データベースが停止状態から起動中の場合、数秒かかることがあります。少し待ってから再試行してください。
      </p>
      <button
        type="button"
        onClick={reset}
        className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink"
      >
        再試行
      </button>
    </main>
  );
}

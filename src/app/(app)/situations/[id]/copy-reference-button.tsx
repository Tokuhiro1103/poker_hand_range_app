"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { copyReferenceToMine } from "@/app/actions/ranges";

export function CopyReferenceButton({
  situationId,
  mineExists,
}: {
  situationId: string;
  mineExists: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex items-center gap-2">
      {error && (
        <span role="alert" className="text-sm text-danger">
          {error}
        </span>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (mineExists && !window.confirm("現在のマイレンジを見本で上書きします。よろしいですか？")) return;
          setError(null);
          startTransition(async () => {
            const res = await copyReferenceToMine(situationId);
            if (res.ok) router.refresh();
            else setError(res.error);
          });
        }}
        className="h-10 rounded-lg border border-line px-4 text-sm text-muted hover:text-ink disabled:opacity-60"
      >
        {pending ? "コピー中…" : "見本をコピーして作成"}
      </button>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { deleteSituation } from "@/app/actions/situations";

export function DeleteButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="h-10 rounded-lg border border-line px-4 text-sm text-danger hover:border-danger/60">
        削除
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-line bg-surface p-5">
          <Dialog.Title className="text-base font-semibold">シチュエーションを削除</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted">
            見本・マイレンジを含め、このシチュエーションのデータはすべて削除されます。元に戻せません。
          </Dialog.Description>
          <div className="mt-5 flex justify-end gap-3">
            <Dialog.Close className="h-10 rounded-lg border border-line px-4 text-sm">
              キャンセル
            </Dialog.Close>
            <button
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await deleteSituation(id);
                  router.push("/situations");
                })
              }
              className="h-10 rounded-lg bg-danger px-4 text-sm font-medium text-black disabled:opacity-60"
            >
              {pending ? "削除中…" : "削除する"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

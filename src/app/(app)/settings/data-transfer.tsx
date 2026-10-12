"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { exportData, importData, type ImportResult } from "@/app/actions/data";
import { MAX_IMPORT_BYTES } from "@/lib/data/export-format";

export function DataTransfer() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [exporting, startExport] = useTransition();
  const [importing, startImport] = useTransition();
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<"skip" | "overwrite">("skip");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | { ok: false; errors: string[] } | null>(null);

  function download() {
    setExportMsg(null);
    startExport(async () => {
      const { filename, json, count } = await exportData();
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setExportMsg(`${count} 件を ${filename} として保存しました`);
      router.refresh();
    });
  }

  function runImport() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setResult(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setResult({ ok: false, errors: ["ファイルが大きすぎます（4MBまで）"] });
      return;
    }
    if (
      mode === "overwrite" &&
      !window.confirm("同じ条件のシチュエーションは、ファイルの内容で上書きされます（元のレンジは失われます）。続けますか？")
    ) {
      return;
    }
    startImport(async () => {
      const text = await file.text();
      const res = await importData(text, mode);
      setResult(res);
      if (res.ok) {
        if (fileRef.current) fileRef.current.value = "";
        setFileName(null);
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">エクスポート</h3>
        <p className="text-xs text-muted">自分のシチュエーション・見本・マイレンジをすべて JSON で保存します。</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={download}
            disabled={exporting}
            className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink disabled:opacity-60"
          >
            {exporting ? "作成中…" : "JSON をダウンロード"}
          </button>
          {exportMsg && (
            <span role="status" className="text-sm text-accent">
              {exportMsg}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-5">
        <h3 className="text-sm font-medium">インポート（バックアップから復元）</h3>
        <p className="text-xs text-muted">
          このアプリでエクスポートした JSON を取り込みます。内容を検証し、1 件でも不正があれば何も取り込みません。
        </p>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted">ファイル</span>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            aria-label="インポートするファイル"
            onChange={(e) => {
              setFileName(e.target.files?.[0]?.name ?? null);
              setResult(null);
            }}
            className="text-sm file:mr-3 file:h-10 file:rounded-lg file:border file:border-line file:bg-surface-2 file:px-4 file:text-ink"
          />
        </label>
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-1 text-muted">同じ条件のシチュエーションが既にあるとき</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" checked={mode === "skip"} onChange={() => setMode("skip")} />
            スキップする（既存のデータを残す）
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" checked={mode === "overwrite"} onChange={() => setMode("overwrite")} />
            上書きする（ファイルの内容で置き換える）
          </label>
        </fieldset>
        <div>
          <button
            type="button"
            onClick={runImport}
            disabled={importing || !fileName}
            className="h-10 rounded-lg border border-line px-4 text-sm hover:border-accent/60 disabled:opacity-50"
          >
            {importing ? "取り込み中…" : "取り込む"}
          </button>
        </div>

        {result?.ok && (
          <p role="status" data-testid="import-result" className="text-sm text-accent">
            取り込みました：新規 {result.created} 件 / 上書き {result.overwritten} 件 / スキップ {result.skipped} 件
          </p>
        )}
        {result && !result.ok && (
          <ul role="alert" data-testid="import-errors" className="flex flex-col gap-1 text-sm text-danger">
            {result.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useStore } from "zustand";
import { saveRange } from "@/app/actions/ranges";
import type { BrushEntry } from "@/lib/poker/frequency";
import { FREQ_TOTAL, type CellFreq } from "@/lib/poker/types";
import { createEditorStore, isDirty, type Cells } from "@/lib/range/editor-store";
import { RangeGrid, formatFreq } from "./range-grid";
import { HandDetail, RangeSummary } from "./summary";
import type { GridAction } from "./types";

const PRESETS = [250, 333, 500, 667, 750, 1000];

export function RangeEditor({
  situationId,
  rangeType,
  rangeLabel,
  actions,
  initialCells,
  referenceCells,
  backHref,
}: {
  situationId: string;
  rangeType: "reference" | "mine";
  rangeLabel: string;
  actions: GridAction[];
  initialCells: Cells;
  /** マイレンジ編集時、見本が存在すればそのセル（コピー用） */
  referenceCells?: Cells;
  backHref: string;
}) {
  const fold = actions.find((a) => a.type === "fold")!;
  // ブラシの並びと数字キー（1〜9）の順：Raise（サイズ順）→ Call / Check → All-in。Fold（消す）は 0
  const paintActions = useMemo(() => {
    const group = (t: GridAction["type"]) => (t === "raise" ? 0 : t === "allin" ? 2 : 1);
    return actions
      .filter((a) => a.type !== "fold")
      .map((a, i) => ({ a, i }))
      .sort((x, y) => group(x.a.type) - group(y.a.type) || x.i - y.i)
      .map(({ a }) => a);
  }, [actions]);

  const [store] = useState(() => createEditorStore(initialCells, fold.id));
  const cells = useStore(store, (s) => s.cells);
  const canUndo = useStore(store, (s) => s.past.length > 0);
  const canRedo = useStore(store, (s) => s.future.length > 0);
  const dirty = useStore(store, isDirty);

  // ブラシ：アクション → 頻度(0.1%単位)。空なら消しゴム（Fold 100%）
  // 初期ブラシは最初の Raise（なければ先頭のアクション）
  const [brush, setBrush] = useState<Record<string, number>>(() => {
    const first = paintActions.find((a) => a.type === "raise") ?? paintActions[0];
    return first ? { [first.id]: FREQ_TOTAL } : {};
  });
  const [selected, setSelected] = useState<string | null>(null);
  const painting = useRef(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, startSaving] = useTransition();

  const brushSum = Object.values(brush).reduce((a, b) => a + b, 0);
  const brushValid = brushSum <= FREQ_TOTAL;
  const brushEntries: BrushEntry[] | null = useMemo(() => {
    const e = Object.entries(brush)
      .filter(([, f]) => f > 0)
      .map(([actionId, freq]) => ({ actionId, freq }));
    return e.length ? e : null; // null = 消しゴム
  }, [brush]);
  const erasing = brushEntries === null;
  const singleActionId = brushEntries?.length === 1 ? brushEntries[0].actionId : null;

  // --- 保存 ---
  const save = useCallback(() => {
    startSaving(async () => {
      const res = await saveRange(situationId, rangeType, store.getState().cells);
      if (res.ok) {
        store.getState().markSaved();
        setStatus({ kind: "ok", text: "保存しました" });
      } else {
        setStatus({ kind: "error", text: res.error });
      }
    });
  }, [situationId, rangeType, store]);

  useEffect(() => {
    if (status?.kind !== "ok") return;
    const t = setTimeout(() => setStatus(null), 2500);
    return () => clearTimeout(t);
  }, [status]);

  // --- 未保存の離脱警告 ---
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // --- ショートカット（PC） ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) store.getState().redo();
        else store.getState().undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        store.getState().redo();
      } else if (mod && key === "s") {
        e.preventDefault();
        save();
      } else if (!mod && e.key === "Escape") {
        setSelected(null);
      } else if (!mod && /^[0-9]$/.test(e.key)) {
        const n = Number(e.key);
        if (n === 0) setBrush({});
        else if (paintActions[n - 1]) setBrush({ [paintActions[n - 1].id]: FREQ_TOTAL });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, save, paintActions]);

  // --- 塗り（ポインタイベント。タップ=1セル、ドラッグ=通過したセル） ---
  const handFromPoint = (x: number, y: number): string | null =>
    (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-hand]")
      ?.dataset.hand ?? null;

  const paintAt = useCallback(
    (hand: string) => {
      setSelected(hand);
      if (!brushValid) return;
      store.getState().paint(hand, brushEntries);
    },
    [brushEntries, brushValid, store],
  );

  function endPaint() {
    if (!painting.current) return;
    painting.current = false;
    store.getState().endStroke();
  }

  const pointerHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const hand = handFromPoint(e.clientX, e.clientY);
      if (!hand) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      store.getState().beginStroke();
      painting.current = true;
      paintAt(hand);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const hand = handFromPoint(e.clientX, e.clientY);
      if (!hand) return;
      if (painting.current) paintAt(hand);
      else if (e.pointerType === "mouse") setSelected(hand);
    },
    onPointerUp: endPaint,
    onPointerCancel: endPaint,
  };

  function setSingle(actionId: string) {
    setBrush({ [actionId]: FREQ_TOTAL });
  }

  function applyPreset(freq: number) {
    if (singleActionId) setBrush({ [singleActionId]: freq });
  }

  function setMixed(actionId: string, percent: number) {
    const tenths = Math.max(0, Math.min(FREQ_TOTAL, Math.round(percent * 10)));
    setBrush((b) => ({ ...b, [actionId]: tenths }));
  }

  function copyFromReference() {
    if (!referenceCells) return;
    if (Object.keys(cells).length > 0 && !window.confirm("現在の内容を見本のレンジで置き換えます。よろしいですか？")) {
      return;
    }
    store.getState().replaceAll(referenceCells);
  }

  function clearAll() {
    if (Object.keys(cells).length === 0) return;
    if (!window.confirm("レンジ全体をクリアします（取り消しで戻せます）。よろしいですか？")) return;
    store.getState().clearAll();
  }

  const selectedCell: CellFreq | undefined = selected ? cells[selected] : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          onClick={(e) => {
            if (dirty && !window.confirm("未保存の変更があります。破棄して戻りますか？")) e.preventDefault();
          }}
          className="text-sm text-muted hover:text-ink"
        >
          ← 戻る
        </Link>
        <div className="flex items-center gap-2">
          <span
            role="status"
            className={`text-sm ${status?.kind === "error" ? "text-danger" : "text-accent"}`}
          >
            {status?.text ?? (dirty ? "未保存の変更あり" : "")}
          </span>
          <button
            type="button"
            onClick={save}
            disabled={saving || !dirty}
            className="h-10 rounded-lg bg-accent px-5 text-sm font-medium text-accent-ink disabled:opacity-50"
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>

      <h1 className="text-lg font-semibold">{rangeLabel}を編集</h1>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,640px)_1fr]">
        <div className="flex flex-col gap-3">
          {/* ブラシ */}
          <section
            aria-label="ブラシ"
            className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3"
          >
            <div className="flex flex-wrap gap-2">
              {paintActions.map((a, i) => {
                const active = singleActionId === a.id;
                const inMix = (brush[a.id] ?? 0) > 0;
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={inMix}
                    onClick={() => setSingle(a.id)}
                    className={`flex h-11 items-center gap-2 rounded-lg border px-3 text-sm ${
                      active
                        ? "border-accent bg-accent/10"
                        : inMix
                          ? "border-accent/50"
                          : "border-line text-muted hover:text-ink"
                    }`}
                  >
                    <span aria-hidden className="inline-block size-3.5 rounded-sm" style={{ backgroundColor: a.color }} />
                    {a.label}
                    <kbd className="hidden rounded border border-line px-1 text-[10px] text-muted sm:inline">
                      {i + 1}
                    </kbd>
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={erasing}
                onClick={() => setBrush({})}
                className={`flex h-11 items-center gap-2 rounded-lg border px-3 text-sm ${
                  erasing ? "border-accent bg-accent/10" : "border-line text-muted hover:text-ink"
                }`}
              >
                <span aria-hidden className="inline-block size-3.5 rounded-sm" style={{ backgroundColor: fold.color }} />
                Fold（消す）
                <kbd className="hidden rounded border border-line px-1 text-[10px] text-muted sm:inline">0</kbd>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">頻度</span>
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={!singleActionId}
                  onClick={() => applyPreset(p)}
                  aria-pressed={singleActionId ? brush[singleActionId] === p : false}
                  className={`h-9 min-w-12 rounded-lg border px-2 text-sm disabled:opacity-40 ${
                    singleActionId && brush[singleActionId] === p
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-line text-muted hover:text-ink"
                  }`}
                >
                  {formatFreq(p)}
                </button>
              ))}
            </div>

            <details className="text-sm">
              <summary className="cursor-pointer text-muted">混合ブラシ（複数アクション）</summary>
              <div className="mt-3 flex flex-col gap-2">
                {paintActions.map((a) => (
                  <label key={a.id} className="flex items-center gap-2">
                    <span aria-hidden className="inline-block size-3.5 rounded-sm" style={{ backgroundColor: a.color }} />
                    <span className="w-28">{a.label}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step={0.1}
                      value={(brush[a.id] ?? 0) / 10}
                      onChange={(e) => setMixed(a.id, Number(e.target.value))}
                      aria-label={`${a.label} の頻度（%）`}
                      className="h-10 w-24 rounded-lg border border-line bg-surface-2 px-2 text-base"
                    />
                    <span className="text-muted">%</span>
                  </label>
                ))}
                <p className={`text-xs ${brushValid ? "text-muted" : "text-danger"}`}>
                  {brushValid
                    ? `残り ${formatFreq(FREQ_TOTAL - brushSum)} は自動で Fold になります`
                    : "合計が100%を超えています。塗れません"}
                </p>
              </div>
            </details>
          </section>

          <RangeGrid
            actions={actions}
            cells={cells}
            selected={selected}
            paintable
            pointerHandlers={pointerHandlers}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => store.getState().undo()}
              disabled={!canUndo}
              className="h-10 rounded-lg border border-line px-4 text-sm disabled:opacity-40"
            >
              ↶ 元に戻す
            </button>
            <button
              type="button"
              onClick={() => store.getState().redo()}
              disabled={!canRedo}
              className="h-10 rounded-lg border border-line px-4 text-sm disabled:opacity-40"
            >
              ↷ やり直す
            </button>
            <button
              type="button"
              onClick={clearAll}
              className="h-10 rounded-lg border border-line px-4 text-sm text-muted hover:text-danger"
            >
              全クリア
            </button>
            {referenceCells && (
              <button
                type="button"
                onClick={copyFromReference}
                className="h-10 rounded-lg border border-line px-4 text-sm text-muted hover:text-ink"
              >
                見本をコピー
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-4 lg:self-start">
          <HandDetail hand={selected} cell={selectedCell} actions={actions} />
          <div className="border-t border-line pt-4">
            <RangeSummary actions={actions} cells={cells} />
          </div>
        </div>
      </div>
    </div>
  );
}

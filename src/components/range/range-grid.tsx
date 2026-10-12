"use client";

import type { PointerEventHandler } from "react";
import type { HandDiff } from "@/lib/poker/compare";
import { HANDS } from "@/lib/poker/hands";
import { FREQ_TOTAL, type CellFreq } from "@/lib/poker/types";
import type { GridAction } from "./types";

export function formatFreq(tenths: number): string {
  const v = tenths / 10;
  return Number.isInteger(v) ? `${v}%` : `${v.toFixed(1)}%`;
}

/** セルの背景：アクション頻度に応じた色の帯。Fold は最後（右端）に置く。 */
export function cellBackground(
  cell: CellFreq | undefined,
  ordered: GridAction[],
  foldColor: string,
  foldId: string,
): string {
  if (!cell) return foldColor;
  const segs: { color: string; pct: number }[] = [];
  let used = 0;
  for (const a of ordered) {
    const f = a.id === foldId ? 0 : (cell[a.id] ?? 0);
    if (f > 0) {
      segs.push({ color: a.color, pct: (f / FREQ_TOTAL) * 100 });
      used += f;
    }
  }
  const rest = FREQ_TOTAL - used;
  if (rest > 0) segs.push({ color: foldColor, pct: (rest / FREQ_TOTAL) * 100 });
  let at = 0;
  const stops = segs.map((s) => {
    const from = at;
    at += s.pct;
    return `${s.color} ${from.toFixed(2)}% ${at.toFixed(2)}%`;
  });
  return stops.length === 1 ? segs[0].color : `linear-gradient(to right, ${stops.join(", ")})`;
}

export function describeCell(
  hand: string,
  cell: CellFreq | undefined,
  actions: GridAction[],
  foldId: string,
): string {
  // 帯の並びに合わせて Fold は最後
  const ordered = [...actions.filter((a) => a.id !== foldId), ...actions.filter((a) => a.id === foldId)];
  const parts = ordered
    .map((a) => {
      const f = a.id === foldId ? FREQ_TOTAL - sumNonFold(cell, foldId) : (cell?.[a.id] ?? 0);
      return f > 0 ? `${a.label} ${formatFreq(f)}` : null;
    })
    .filter(Boolean);
  return `${hand}：${parts.join("、")}`;
}

function sumNonFold(cell: CellFreq | undefined, foldId: string): number {
  if (!cell) return 0;
  return Object.entries(cell).reduce((s, [id, v]) => (id === foldId ? s : s + v), 0);
}

/** 差分セルの配色（色だけに頼らず、マークと数値も併記する） */
export const DIFF_STYLE = {
  match: { background: "#18202a", color: "#8b98a9" },
  small: { background: "#a8791f", color: "#ffffff" },
  large: { background: "#c0455b", color: "#ffffff" },
} as const;

export const DIFF_MARK = { none: "", over: "＋", under: "－", different: "≠" } as const;

export const DIFF_KIND_LABEL = {
  none: "一致",
  over: "入れすぎ",
  under: "足りない",
  different: "アクション違い",
} as const;

export function RangeGrid({
  actions,
  cells,
  selected,
  onSelect,
  paintable = false,
  pointerHandlers,
  diffs,
  name,
  label = "13×13 ハンドレンジ",
}: {
  actions: GridAction[];
  cells: Record<string, CellFreq>;
  selected?: string | null;
  /** 閲覧時のクリック・タップ／ホバーによる選択 */
  onSelect?: (hand: string) => void;
  /** 編集時：グリッド内のタッチをスクロールではなく塗りに割り当てる（F-21a） */
  paintable?: boolean;
  pointerHandlers?: {
    onPointerDown: PointerEventHandler<HTMLDivElement>;
    onPointerMove: PointerEventHandler<HTMLDivElement>;
    onPointerUp: PointerEventHandler<HTMLDivElement>;
    onPointerCancel: PointerEventHandler<HTMLDivElement>;
  };
  /** 指定すると、頻度の帯ではなく差分の大きさで色分けする（比較の差分グリッド） */
  diffs?: Map<string, HandDiff>;
  /** 比較画面で同じハンドを持つ複数グリッドを区別する識別子 */
  name?: string;
  label?: string;
}) {
  const fold = actions.find((a) => a.type === "fold")!;

  return (
    <div
      role="grid"
      aria-label={label}
      data-grid={name}
      className={`grid w-full select-none gap-px rounded-xl border border-line bg-line p-px ${
        paintable ? "touch-none" : ""
      }`}
      style={{ gridTemplateColumns: "repeat(13, minmax(0, 1fr))" }}
      {...pointerHandlers}
    >
      {HANDS.map((hand) => {
        const cell = cells[hand];
        const diff = diffs?.get(hand);
        const style = diff
          ? DIFF_STYLE[diff.severity]
          : { background: cellBackground(cell, actions, fold.color, fold.id), color: "#fff" };
        const aria = diff
          ? `${hand}：${DIFF_KIND_LABEL[diff.kind]}${diff.severity === "match" ? "" : `（ズレ ${formatFreq(diff.deviation)}）`}`
          : describeCell(hand, cell, actions, fold.id);
        return (
          <button
            key={hand}
            type="button"
            data-hand={hand}
            aria-label={aria}
            aria-pressed={selected === hand}
            onClick={onSelect && !paintable ? () => onSelect(hand) : undefined}
            onPointerEnter={
              onSelect && !paintable
                ? (e) => {
                    if (e.pointerType === "mouse") onSelect(hand);
                  }
                : undefined
            }
            className={`relative flex aspect-square items-center justify-center overflow-hidden text-[clamp(7px,2.3vw,12px)] font-medium leading-none ${
              diff ? "" : "[text-shadow:0_1px_2px_rgb(0_0_0/0.85)]"
            } ${selected === hand ? "z-10 outline-2 -outline-offset-2 outline-white" : ""}`}
            style={style}
          >
            {hand}
            {diff && diff.kind !== "none" && (
              <span
                aria-hidden
                className="absolute right-px top-0 text-[clamp(6px,1.8vw,10px)] font-bold leading-none"
              >
                {DIFF_MARK[diff.kind]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

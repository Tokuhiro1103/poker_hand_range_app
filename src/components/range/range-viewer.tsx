"use client";

import { useState } from "react";
import type { CellFreq } from "@/lib/poker/types";
import { RangeGrid } from "./range-grid";
import { HandDetail, RangeSummary } from "./summary";
import type { GridAction } from "./types";

/** 閲覧用：グリッド＋集計＋ハンド詳細。PC はホバー／クリック、スマホはタップで選択。 */
export function RangeViewer({
  actions,
  cells,
}: {
  actions: GridAction[];
  cells: Record<string, CellFreq>;
}) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,640px)_1fr]">
      <RangeGrid actions={actions} cells={cells} selected={selected} onSelect={setSelected} />
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-4 lg:self-start">
        <HandDetail hand={selected} cell={selected ? cells[selected] : undefined} actions={actions} />
        <div className="border-t border-line pt-4">
          <RangeSummary actions={actions} cells={cells} />
        </div>
      </div>
    </div>
  );
}

import { summarizeRange } from "@/lib/poker/frequency";
import { comboCount } from "@/lib/poker/hands";
import { FREQ_TOTAL, type CellFreq, type RangeData } from "@/lib/poker/types";
import { formatFreq } from "./range-grid";
import type { GridAction } from "./types";

/** アクションごとの合計頻度（%）とコンボ数（F-41）。凡例を兼ねる。 */
export function RangeSummary({
  actions,
  cells,
}: {
  actions: GridAction[];
  cells: Record<string, CellFreq>;
}) {
  const fold = actions.find((a) => a.type === "fold")!;
  const data: RangeData = new Map(Object.entries(cells));
  const rows = summarizeRange(
    data,
    actions.map((a) => ({ id: a.id, type: a.type, size: a.size })),
    fold.id,
  );
  const played = rows.filter((r) => r.actionId !== fold.id).reduce((s, r) => s + r.combos, 0);

  return (
    <section aria-label="アクション別の集計" className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1.5 text-sm">
        {actions.map((a) => {
          const r = rows.find((x) => x.actionId === a.id)!;
          return (
            <li key={a.id} className="flex items-center gap-2">
              <span aria-hidden className="inline-block size-3.5 shrink-0 rounded-sm" style={{ backgroundColor: a.color }} />
              <span className="flex-1">{a.label}</span>
              <span className="tabular-nums">{r.percent.toFixed(1)}%</span>
              <span className="w-28 whitespace-nowrap text-right tabular-nums text-muted">
                {r.combos.toFixed(1)} combos
              </span>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line pt-2 text-xs text-muted">
        参加率（Fold 以外）{((played / 1326) * 100).toFixed(1)}% · {played.toFixed(1)} / 1326 combos
      </p>
    </section>
  );
}

/** 選択したハンドの各アクション頻度（F-42）。 */
export function HandDetail({
  hand,
  cell,
  actions,
}: {
  hand: string | null;
  cell: CellFreq | undefined;
  actions: GridAction[];
}) {
  if (!hand) {
    return <p className="text-sm text-muted">ハンドを選ぶと、各アクションの頻度を表示します。</p>;
  }
  const fold = actions.find((a) => a.type === "fold")!;
  const nonFold = cell
    ? Object.entries(cell).reduce((s, [id, v]) => (id === fold.id ? s : s + v), 0)
    : 0;

  return (
    <section aria-label={`${hand} の頻度`} className="flex flex-col gap-2">
      <h3 className="flex items-baseline gap-2 text-base font-semibold">
        {hand}
        <span className="text-xs font-normal text-muted">{comboCount(hand)} combos</span>
      </h3>
      <ul className="flex flex-col gap-1.5 text-sm">
        {actions.map((a) => {
          const f = a.id === fold.id ? FREQ_TOTAL - nonFold : (cell?.[a.id] ?? 0);
          return (
            <li key={a.id} className={`flex items-center gap-2 ${f === 0 ? "text-muted" : ""}`}>
              <span aria-hidden className="inline-block size-3.5 shrink-0 rounded-sm" style={{ backgroundColor: a.color }} />
              <span className="flex-1">{a.label}</span>
              <span className="tabular-nums">{formatFreq(f)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

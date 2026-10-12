"use client";

import { useMemo, useState } from "react";
import {
  compareRanges,
  deviation,
  bucketize,
  listDiffs,
  type DiffSort,
  type Granularity,
  type HandDiff,
} from "@/lib/poker/compare";
import { getCell } from "@/lib/poker/frequency";
import { HANDS, comboCount } from "@/lib/poker/hands";
import type { CellFreq, RangeData } from "@/lib/poker/types";
import {
  DIFF_KIND_LABEL,
  DIFF_MARK,
  DIFF_STYLE,
  RangeGrid,
  formatFreq,
} from "@/components/range/range-grid";
import type { GridAction } from "@/components/range/types";

type Panel = "reference" | "mine" | "diff";
const PANEL_LABEL: Record<Panel, string> = { reference: "見本", mine: "マイレンジ", diff: "差分" };

export function CompareView({
  actions,
  reference,
  mine,
}: {
  actions: GridAction[];
  reference: Record<string, CellFreq>;
  mine: Record<string, CellFreq>;
}) {
  const fold = actions.find((a) => a.type === "fold")!;
  const defs = useMemo(() => actions.map((a) => ({ id: a.id, type: a.type, size: a.size })), [actions]);
  const refData: RangeData = useMemo(() => new Map(Object.entries(reference)), [reference]);
  const mineData: RangeData = useMemo(() => new Map(Object.entries(mine)), [mine]);

  const [granularity, setGranularity] = useState<Granularity>("merged");
  const [sort, setSort] = useState<DiffSort>("deviation");
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("diff");

  const hasRaiseSizes = actions.filter((a) => a.type === "raise").length > 1;

  const cmp = useMemo(
    () => compareRanges(refData, mineData, defs, fold.id, granularity),
    [refData, mineData, defs, fold.id, granularity],
  );
  const diffMap = useMemo(() => new Map(cmp.diffs.map((d) => [d.hand, d])), [cmp]);
  const list = useMemo(() => listDiffs(cmp.diffs, sort), [cmp, sort]);
  const counts = useMemo(
    () => ({
      large: cmp.diffs.filter((d) => d.severity === "large").length,
      small: cmp.diffs.filter((d) => d.severity === "small").length,
    }),
    [cmp],
  );

  /** 一覧の行から、該当ハンドのセルへジャンプする（F-55） */
  function jumpTo(hand: string) {
    setSelected(hand);
    setPanel("diff");
    // スマホではタブ切り替え後に描画されるのを待ってからスクロール
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(`[data-grid="diff"] [data-hand="${hand}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      }),
    );
  }

  const gridCommon = { actions, selected, onSelect: setSelected };

  return (
    <div className="flex flex-col gap-5">
      {/* 一致率・参加率 */}
      <section
        aria-label="一致率"
        className="grid gap-4 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-[auto_1fr] sm:items-center"
      >
        <div>
          <p className="text-xs text-muted">一致率（コンボ数で加重）</p>
          <p className="text-3xl font-semibold tabular-nums" data-testid="match-rate">
            {cmp.matchRate.toFixed(1)}%
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <Stat label="参加率 見本" value={`${cmp.refParticipationRate.toFixed(1)}%`} />
          <Stat label="参加率 自分" value={`${cmp.mineParticipationRate.toFixed(1)}%`} />
          <Stat label="大きなズレ" value={`${counts.large} ハンド`} />
          <Stat label="小さなズレ" value={`${counts.small} ハンド`} />
        </dl>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* 凡例 */}
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-label="差分の凡例">
          <Legend swatch={DIFF_STYLE.match.background}>一致</Legend>
          <Legend swatch={DIFF_STYLE.small.background}>小さなズレ（25%未満）</Legend>
          <Legend swatch={DIFF_STYLE.large.background}>大きなズレ（25%以上）</Legend>
          <li>{DIFF_MARK.over} 入れすぎ</li>
          <li>{DIFF_MARK.under} 足りない</li>
          <li>{DIFF_MARK.different} アクション違い</li>
        </ul>
        {hasRaiseSizes && (
          <div className="inline-flex rounded-xl border border-line bg-surface p-1 text-sm" role="group" aria-label="Raise の比較単位">
            {(
              [
                ["merged", "Raise 合算"],
                ["bySize", "サイズ別"],
              ] as const
            ).map(([g, text]) => (
              <button
                key={g}
                type="button"
                aria-pressed={granularity === g}
                onClick={() => setGranularity(g)}
                className={`h-8 rounded-lg px-3 ${
                  granularity === g ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {text}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* スマホ：タブ切り替え（PC は 3 つ並べて表示） */}
      <div role="tablist" className="inline-flex w-fit rounded-xl border border-line bg-surface p-1 text-sm lg:hidden">
        {(["reference", "mine", "diff"] as const).map((p) => (
          <button
            key={p}
            role="tab"
            type="button"
            aria-selected={panel === p}
            onClick={() => setPanel(p)}
            className={`h-9 rounded-lg px-4 ${panel === p ? "bg-surface-2 text-ink" : "text-muted"}`}
          >
            {PANEL_LABEL[p]}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <GridPanel title="見本" visible={panel === "reference"}>
          <RangeGrid {...gridCommon} cells={reference} name="reference" label="見本のレンジ" />
        </GridPanel>
        <GridPanel title="マイレンジ" visible={panel === "mine"}>
          <RangeGrid {...gridCommon} cells={mine} name="mine" label="マイレンジ" />
        </GridPanel>
        <GridPanel title="差分" visible={panel === "diff"}>
          <RangeGrid {...gridCommon} cells={{}} diffs={diffMap} name="diff" label="差分" />
        </GridPanel>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_1fr]">
        <HandCompare
          hand={selected}
          actions={actions}
          refData={refData}
          mineData={mineData}
          diff={selected ? diffMap.get(selected) : undefined}
          fold={fold.id}
        />

        {/* 差分のあるハンド一覧 */}
        <section aria-label="差分のあるハンド" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">
              差分のあるハンド <span className="text-muted">（{list.length}）</span>
            </h2>
            <div className="inline-flex rounded-lg border border-line p-0.5 text-xs" role="group" aria-label="並び順">
              {(
                [
                  ["deviation", "差分の大きさ順"],
                  ["hand", "ハンド順"],
                ] as const
              ).map(([s, text]) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={sort === s}
                  onClick={() => setSort(s)}
                  className={`h-8 rounded-md px-3 ${sort === s ? "bg-surface-2 text-ink" : "text-muted"}`}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
          {list.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">差分はありません。完全に一致しています。</p>
          ) : (
            <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto text-sm">
              {list.map((d) => (
                <li key={d.hand}>
                  <button
                    type="button"
                    onClick={() => jumpTo(d.hand)}
                    aria-label={`${d.hand} ${DIFF_KIND_LABEL[d.kind]} ズレ ${formatFreq(d.deviation)}`}
                    className={`grid w-full grid-cols-[3.5rem_1fr_auto] items-center gap-3 px-2 py-2 text-left hover:bg-surface-2 ${
                      selected === d.hand ? "bg-surface-2" : ""
                    }`}
                  >
                    <span className="font-medium">{d.hand}</span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span
                          aria-hidden
                          className="inline-block size-3 rounded-sm"
                          style={{ background: DIFF_STYLE[d.severity].background }}
                        />
                        {DIFF_MARK[d.kind]} {DIFF_KIND_LABEL[d.kind]}
                      </span>
                      <span className="basis-full whitespace-nowrap text-xs text-muted sm:basis-auto">
                        参加 {formatFreq(d.refParticipation)} → {formatFreq(d.mineParticipation)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap tabular-nums">ズレ {formatFreq(d.deviation)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function GridPanel({
  title,
  visible,
  children,
}: {
  title: string;
  visible: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`${visible ? "flex" : "hidden"} flex-col gap-2 lg:flex`}>
      <h2 className="hidden text-sm font-medium text-muted lg:block">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Legend({ swatch, children }: { swatch: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className="inline-block size-3 rounded-sm border border-line" style={{ background: swatch }} />
      {children}
    </li>
  );
}

/** 選択したハンドの見本とマイレンジを並べて表示する（F-53） */
function HandCompare({
  hand,
  actions,
  refData,
  mineData,
  diff,
  fold,
}: {
  hand: string | null;
  actions: GridAction[];
  refData: RangeData;
  mineData: RangeData;
  diff: HandDiff | undefined;
  fold: string;
}) {
  if (!hand || !HANDS.includes(hand) || !diff) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
        ハンドを選ぶと、見本とマイレンジの頻度を並べて表示します。
      </section>
    );
  }
  const refCell = getCell(refData, hand, fold);
  const mineCell = getCell(mineData, hand, fold);
  // 詳細表は常にサイズ別。判定は選択中の粒度（diff）に従う
  const rows = actions
    .filter((a) => a.id !== fold)
    .concat(actions.filter((a) => a.id === fold))
    .map((a) => ({ a, r: refCell[a.id] ?? 0, m: mineCell[a.id] ?? 0 }))
    .filter((x) => x.r > 0 || x.m > 0);
  const defs = actions.map((a) => ({ id: a.id, type: a.type, size: a.size }));
  const sizeDev = deviation(bucketize(refCell, defs, "bySize"), bucketize(mineCell, defs, "bySize"));

  const signed = (n: number) => (n === 0 ? "±0" : `${n > 0 ? "+" : "−"}${formatFreq(Math.abs(n)).replace("%", "")}`);

  return (
    <section aria-label={`${hand} の比較`} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <h3 className="flex items-baseline gap-2 text-base font-semibold">
        {hand}
        <span className="text-xs font-normal text-muted">{comboCount(hand)} combos</span>
      </h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="pb-1 font-normal">アクション</th>
            <th className="pb-1 text-right font-normal">見本</th>
            <th className="pb-1 text-right font-normal">自分</th>
            <th className="pb-1 text-right font-normal">差</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ a, r, m }) => (
            <tr key={a.id} className="border-t border-line">
              <td className="py-1.5">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="inline-block size-3 rounded-sm" style={{ backgroundColor: a.color }} />
                  {a.label}
                </span>
              </td>
              <td className="text-right">{formatFreq(r)}</td>
              <td className="text-right">{formatFreq(m)}</td>
              <td className={`text-right ${m === r ? "text-muted" : ""}`}>{signed(m - r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line pt-2 text-sm" data-testid="verdict">
        判定：
        {diff.kind === "none"
          ? sizeDev > 0
            ? "一致（Raise 合算。サイズ別では差があります）"
            : "一致"
          : `${DIFF_KIND_LABEL[diff.kind]}（ズレ ${formatFreq(diff.deviation)}）`}
      </p>
      <p className="text-xs text-muted">
        参加率（Fold 以外）見本 {formatFreq(diff.refParticipation)} / 自分 {formatFreq(diff.mineParticipation)}
      </p>
    </section>
  );
}

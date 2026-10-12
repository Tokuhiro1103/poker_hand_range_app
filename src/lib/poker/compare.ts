import { HANDS, TOTAL_COMBOS, comboCount } from "./hands";
import { getCell } from "./frequency";
import { FREQ_TOTAL, type ActionDef, type CellFreq, type RangeData } from "./types";

/** Raise をサイズ別に見るか、1 つの Raise として合算するか（F-58） */
export type Granularity = "merged" | "bySize";

/** ズレ（0〜1000）がこの値未満なら「小さなズレ」、以上なら「大きなズレ」 */
export const SMALL_DEVIATION_LIMIT = 250;

export type DiffSeverity = "match" | "small" | "large";
/** over: 入れすぎ / under: 足りない / different: 参加率は同じだが内訳が違う */
export type DiffKind = "none" | "over" | "under" | "different";

export interface HandDiff {
  hand: string;
  /** Σ|見本 − 自分| ÷ 2（0〜1000） */
  deviation: number;
  /** Fold 以外の合計頻度（0〜1000） */
  refParticipation: number;
  mineParticipation: number;
  severity: DiffSeverity;
  kind: DiffKind;
}

/** 比較用にアクションを集約したキーへ変換する。merged では raise を 1 つにまとめる。 */
function bucketKey(action: ActionDef, granularity: Granularity): string {
  if (granularity === "merged" && action.type === "raise") return "raise:*";
  return action.id;
}

export function bucketize(
  cell: CellFreq,
  actions: ActionDef[],
  granularity: Granularity,
): CellFreq {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const out: CellFreq = {};
  for (const [id, freq] of Object.entries(cell)) {
    const action = byId.get(id);
    if (!action) continue;
    const key = bucketKey(action, granularity);
    out[key] = (out[key] ?? 0) + freq;
  }
  return out;
}

export function deviation(a: CellFreq, b: CellFreq): number {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let sum = 0;
  for (const k of keys) sum += Math.abs((a[k] ?? 0) - (b[k] ?? 0));
  return sum / 2;
}

export function participation(cell: CellFreq, foldId: string): number {
  return FREQ_TOTAL - (cell[foldId] ?? 0);
}

export function diffHand(
  hand: string,
  ref: RangeData,
  mine: RangeData,
  actions: ActionDef[],
  foldId: string,
  granularity: Granularity,
): HandDiff {
  const refCell = getCell(ref, hand, foldId);
  const mineCell = getCell(mine, hand, foldId);
  const dev = deviation(
    bucketize(refCell, actions, granularity),
    bucketize(mineCell, actions, granularity),
  );
  const refP = participation(refCell, foldId);
  const mineP = participation(mineCell, foldId);

  const severity: DiffSeverity =
    dev === 0 ? "match" : dev < SMALL_DEVIATION_LIMIT ? "small" : "large";
  let kind: DiffKind = "none";
  if (dev > 0) kind = mineP > refP ? "over" : mineP < refP ? "under" : "different";

  return {
    hand,
    deviation: dev,
    refParticipation: refP,
    mineParticipation: mineP,
    severity,
    kind,
  };
}

export interface Comparison {
  diffs: HandDiff[];
  /** 一致率（%）。コンボ数で重み付け（4.5.2） */
  matchRate: number;
  /** 参加率（%）= 全 1326 コンボに対する Fold 以外の割合 */
  refParticipationRate: number;
  mineParticipationRate: number;
}

export function compareRanges(
  ref: RangeData,
  mine: RangeData,
  actions: ActionDef[],
  foldId: string,
  granularity: Granularity = "merged",
): Comparison {
  const diffs = HANDS.map((h) => diffHand(h, ref, mine, actions, foldId, granularity));
  let weighted = 0;
  let refCombos = 0;
  let mineCombos = 0;
  for (const d of diffs) {
    const n = comboCount(d.hand);
    weighted += d.deviation * n;
    refCombos += (d.refParticipation * n) / FREQ_TOTAL;
    mineCombos += (d.mineParticipation * n) / FREQ_TOTAL;
  }
  return {
    diffs,
    matchRate: 100 - weighted / TOTAL_COMBOS / (FREQ_TOTAL / 100),
    refParticipationRate: (refCombos / TOTAL_COMBOS) * 100,
    mineParticipationRate: (mineCombos / TOTAL_COMBOS) * 100,
  };
}

export type DiffSort = "deviation" | "hand";

/** 差分のあるハンドの一覧（F-54）。 */
export function listDiffs(diffs: HandDiff[], sort: DiffSort): HandDiff[] {
  const list = diffs.filter((d) => d.severity !== "match");
  if (sort === "deviation") {
    // 同値は HANDS の並び（強い順）を維持するため、安定ソートで差の大きい順
    return list
      .map((d, i) => ({ d, i }))
      .sort((a, b) => b.d.deviation - a.d.deviation || a.i - b.i)
      .map(({ d }) => d);
  }
  return list;
}

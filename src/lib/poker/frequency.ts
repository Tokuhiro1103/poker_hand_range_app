import { HANDS, TOTAL_COMBOS, comboCount } from "./hands";
import { FREQ_TOTAL, type ActionDef, type CellFreq, type RangeData } from "./types";

export interface BrushEntry {
  actionId: string;
  freq: number;
}

export function sumFreq(cell: CellFreq): number {
  return Object.values(cell).reduce((a, b) => a + b, 0);
}

/**
 * ブラシ（アクション＋頻度）からセルを作る。合計が 100% に満たない分は Fold に割り当てる（F-25）。
 * 合計が 100% を超える場合や頻度が不正な場合は null。
 */
export function buildCell(entries: BrushEntry[], foldId: string): CellFreq | null {
  const cell: CellFreq = {};
  for (const { actionId, freq } of entries) {
    if (!Number.isInteger(freq) || freq < 0 || freq > FREQ_TOTAL) return null;
    if (actionId === foldId) continue;
    cell[actionId] = (cell[actionId] ?? 0) + freq;
  }
  const rest = FREQ_TOTAL - sumFreq(cell);
  if (rest < 0) return null;
  if (rest > 0) cell[foldId] = rest;
  return removeZero(cell);
}

function removeZero(cell: CellFreq): CellFreq {
  return Object.fromEntries(Object.entries(cell).filter(([, v]) => v > 0));
}

/** 保存用の整形。Fold 100%（＝未登録）のハンドは保存しない。 */
export function isEmptyCell(cell: CellFreq | undefined, foldId: string): boolean {
  if (!cell) return true;
  const nonFold = Object.entries(cell).filter(([id, v]) => id !== foldId && v > 0);
  return nonFold.length === 0;
}

/** 未登録ハンドは Fold 100% として返す。 */
export function getCell(range: RangeData, hand: string, foldId: string): CellFreq {
  return range.get(hand) ?? { [foldId]: FREQ_TOTAL };
}

export function isValidCell(cell: CellFreq): boolean {
  return (
    sumFreq(cell) === FREQ_TOTAL &&
    Object.values(cell).every((v) => Number.isInteger(v) && v >= 0)
  );
}

export interface ActionSummary {
  actionId: string;
  /** 加重コンボ数（頻度を掛けた値） */
  combos: number;
  /** 全 1326 コンボに対する割合（%） */
  percent: number;
}

/** アクションごとの合計コンボ数と割合（F-41）。 */
export function summarizeRange(
  range: RangeData,
  actions: ActionDef[],
  foldId: string,
): ActionSummary[] {
  const combos = new Map<string, number>(actions.map((a) => [a.id, 0]));
  for (const hand of HANDS) {
    const cell = getCell(range, hand, foldId);
    const n = comboCount(hand);
    for (const [id, freq] of Object.entries(cell)) {
      combos.set(id, (combos.get(id) ?? 0) + (n * freq) / FREQ_TOTAL);
    }
  }
  return actions.map((a) => {
    const c = combos.get(a.id) ?? 0;
    return { actionId: a.id, combos: c, percent: (c / TOTAL_COMBOS) * 100 };
  });
}

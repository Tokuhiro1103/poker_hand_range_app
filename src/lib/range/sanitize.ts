import { isValidHand } from "@/lib/poker/hands";
import { FREQ_TOTAL, type CellFreq } from "@/lib/poker/types";

export type SanitizeResult =
  | { ok: true; cells: Record<string, CellFreq> }
  | { ok: false; error: string };

/**
 * 保存データの検証（サーバー側）。
 * - ハンドは 169 種のみ、アクションは当該シチュエーションのもののみ
 * - 頻度は 0〜1000 の整数、1 ハンドの合計は 1000（100%）
 * - Fold 100% のみのハンド（＝未登録と同じ）は保存対象から外す
 */
export function sanitizeCells(
  raw: Record<string, Record<string, number>>,
  validActionIds: Set<string>,
  foldId: string,
): SanitizeResult {
  const out: Record<string, CellFreq> = {};
  for (const [hand, cell] of Object.entries(raw)) {
    if (!isValidHand(hand)) return { ok: false, error: `不正なハンドです: ${hand}` };
    const cleaned: CellFreq = {};
    let sum = 0;
    for (const [actionId, freq] of Object.entries(cell)) {
      if (!validActionIds.has(actionId)) return { ok: false, error: `不正なアクションです（${hand}）` };
      if (!Number.isInteger(freq) || freq < 0 || freq > FREQ_TOTAL) {
        return { ok: false, error: `頻度が不正です（${hand}）` };
      }
      if (freq === 0) continue;
      cleaned[actionId] = freq;
      sum += freq;
    }
    if (sum !== FREQ_TOTAL) return { ok: false, error: `${hand} の頻度の合計が100%ではありません` };
    const nonFold = Object.keys(cleaned).filter((id) => id !== foldId);
    if (nonFold.length === 0) continue;
    out[hand] = cleaned;
  }
  return { ok: true, cells: out };
}

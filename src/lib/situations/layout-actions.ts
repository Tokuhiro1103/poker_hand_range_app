import { colorsFor, sortActionItems } from "@/lib/poker/actions-config";

export const FOLD_COLOR = "#46566d";

/** Fold 以外のアクションを並び順・色つきで返す（sortOrder は Fold=0 の次から）。元の要素の追加プロパティは保持する。 */
export function layoutActions<T extends { type: "check" | "call" | "raise" | "allin"; size: number | null }>(
  items: T[],
): (T & { color: string; sortOrder: number })[] {
  const sorted = sortActionItems(items);
  const colors = colorsFor(sorted);
  return sorted.map((it, i) => ({ ...it, color: colors[i], sortOrder: i + 1 }));
}

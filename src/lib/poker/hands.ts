export const RANKS = [
  "A",
  "K",
  "Q",
  "J",
  "T",
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2",
] as const;

export const TOTAL_COMBOS = 1326;

export type HandKind = "pair" | "suited" | "offsuit";

/** 13×13 グリッドの (row, col) に対応するハンド名。対角＝ペア、右上＝スーテッド、左下＝オフスーツ。 */
export function handAt(row: number, col: number): string {
  const r = RANKS[row];
  const c = RANKS[col];
  if (row === col) return `${r}${c}`;
  if (row < col) return `${r}${c}s`;
  return `${c}${r}o`;
}

export const HANDS: readonly string[] = RANKS.flatMap((_, row) =>
  RANKS.map((_, col) => handAt(row, col)),
);

export function handKind(hand: string): HandKind {
  if (hand.length === 2) return "pair";
  return hand.endsWith("s") ? "suited" : "offsuit";
}

export function comboCount(hand: string): number {
  switch (handKind(hand)) {
    case "pair":
      return 6;
    case "suited":
      return 4;
    case "offsuit":
      return 12;
  }
}

export function gridPosition(hand: string): { row: number; col: number } {
  const hi = RANKS.indexOf(hand[0] as (typeof RANKS)[number]);
  const lo = RANKS.indexOf(hand[1] as (typeof RANKS)[number]);
  if (hi < 0 || lo < 0) throw new Error(`invalid hand: ${hand}`);
  switch (handKind(hand)) {
    case "pair":
      return { row: hi, col: hi };
    case "suited":
      return { row: hi, col: lo };
    case "offsuit":
      return { row: lo, col: hi };
  }
}

export function isValidHand(hand: string): boolean {
  return HANDS.includes(hand);
}

/** 頻度は 0.1% 単位の整数（0〜1000）で扱う。合計 1000 = 100%。 */
export const FREQ_TOTAL = 1000;

export type ActionType = "fold" | "check" | "call" | "raise" | "allin";

export interface ActionDef {
  id: string;
  type: ActionType;
  /** raise のサイズ（BB 倍率など）。raise 以外は null */
  size: number | null;
}

/** 1 ハンドのアクション頻度。キーは action id。未登録アクションは 0。 */
export type CellFreq = Record<string, number>;

/** ハンド名 → 頻度。未登録ハンドは Fold 100% として扱う。 */
export type RangeData = Map<string, CellFreq>;

export type GameType = "tournament" | "cash";
export type TableSize = 6 | 8 | 9;

export type Position =
  | "UTG"
  | "UTG1"
  | "UTG2"
  | "LJ"
  | "HJ"
  | "CO"
  | "BTN"
  | "SB"
  | "BB";

export type Scenario =
  | "rfi"
  | "limp"
  | "vs_open"
  | "vs_limp"
  | "vs_3bet"
  | "vs_4bet"
  | "vs_allin";

/** コーラーが「どのアクションにコールしたか」 */
export type Facing = "limp" | "open" | "3bet" | "4bet" | "allin";

export interface Caller {
  position: Position;
  facing: Facing;
}

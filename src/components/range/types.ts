import type { ActionType } from "@/lib/poker/types";

/** クライアントへ渡すアクション情報（表示用の label 付き） */
export interface GridAction {
  id: string;
  type: ActionType;
  size: number | null;
  color: string;
  label: string;
}

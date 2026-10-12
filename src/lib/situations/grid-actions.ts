import type { GridAction } from "@/components/range/types";
import { actionName } from "@/lib/poker/labels";
import type { ActionRecord } from "./queries";

/** 表示用：並び順（Fold → Check → Call → Raise → All-in）に整え、ラベルを付ける。 */
export function toGridActions(actions: ActionRecord[]): GridAction[] {
  return [...actions]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((a) => ({
      id: a.id,
      type: a.type,
      size: a.size,
      color: a.color,
      label: actionName(a.type, a.size),
    }));
}

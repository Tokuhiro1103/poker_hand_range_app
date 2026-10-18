import { allowedActionTypes, requiredActionTypes } from "./situation";
import type { ActionType, Position, Scenario } from "./types";

/** アクション色（独自パレット）。色だけに頼らず、凡例・数値も併記する。 */
export const ACTION_COLORS = {
  fold: "#46566d",
  check: "#3fb6a8",
  call: "#76c06f",
  allin: "#9a7cf5",
  /** Raise はサイズの小さい順に割り当てる */
  raise: ["#f2b04d", "#ee8a4f", "#e5625f", "#cc4a86", "#b5368f"],
} as const;

export interface ActionItem {
  /** 既存アクションなら DB の id */
  id?: string;
  type: Exclude<ActionType, "fold">;
  size: number | null;
}

/** 表示・保存順：Check → Call → Raise（サイズ昇順）→ All-in。Fold は常に先頭（別扱い）。 */
export function sortActionItems<T extends { type: ActionType; size: number | null }>(
  items: T[],
): T[] {
  const rank: Record<ActionType, number> = { fold: 0, check: 1, call: 2, raise: 3, allin: 4 };
  return [...items].sort(
    (a, b) => rank[a.type] - rank[b.type] || (a.size ?? 0) - (b.size ?? 0),
  );
}

/** ソート済みの並びに対する色を返す（Raise は出現順に割り当て） */
export function colorsFor(items: { type: ActionType }[]): string[] {
  let raiseIdx = 0;
  return items.map((it) => {
    if (it.type === "raise") {
      return ACTION_COLORS.raise[Math.min(raiseIdx++, ACTION_COLORS.raise.length - 1)];
    }
    return ACTION_COLORS[it.type];
  });
}

/** 状況ごとのアクション初期構成（Raise サイズは目安。後から自由に変更できる） */
const DEFAULT_RAISE_SIZES: Record<Scenario, number[]> = {
  rfi: [2.5],
  vs_open: [7.5],
  vs_limp: [4],
  vs_3bet: [22],
  vs_4bet: [],
  vs_allin: [],
};

export function defaultActionItems(scenario: Scenario, position: Position): ActionItem[] {
  const items: ActionItem[] = requiredActionTypes(scenario, position).map((type) => ({
    type,
    size: null,
  }));
  if (allowedActionTypes(scenario, position).includes("raise")) {
    for (const size of DEFAULT_RAISE_SIZES[scenario]) items.push({ type: "raise", size });
  }
  return sortActionItems(items);
}

/**
 * 常に含めるアクション（Check / Call / All-in）を補い、その状況で使えないアクションを外す。
 * Raise は与えられたものをそのまま残す。既存アクションの id は種類ごとに引き継ぐ。
 */
export function withRequiredActions(
  items: ActionItem[],
  scenario: Scenario,
  position: Position,
  known: ActionItem[] = [],
): ActionItem[] {
  const allowed = allowedActionTypes(scenario, position);
  const kept = items.filter((i) => allowed.includes(i.type));
  for (const type of requiredActionTypes(scenario, position)) {
    if (!kept.some((i) => i.type === type)) {
      kept.push({ type, size: null, id: known.find((k) => k.type === type)?.id });
    }
  }
  return kept;
}

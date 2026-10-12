import { POSITION_LABEL } from "./situation";
import type { ActionType, Caller, Facing, Position, Scenario } from "./types";

export const SCENARIO_LABEL: Record<Scenario, string> = {
  rfi: "RFI",
  limp: "Limp",
  vs_open: "vs Open",
  vs_limp: "vs Limp",
  vs_3bet: "vs 3bet",
  vs_4bet: "vs 4bet",
  vs_allin: "vs All-in",
};

export const ACTION_LABEL: Record<ActionType, string> = {
  fold: "Fold",
  check: "Check",
  call: "Call",
  raise: "Raise",
  allin: "All-in",
};

export const FACING_LABEL: Record<Facing, string> = {
  limp: "Limp",
  open: "Open",
  "3bet": "3bet",
  "4bet": "4bet",
  allin: "All-in",
};

export const GAME_TYPE_LABEL = { tournament: "トーナメント", cash: "キャッシュ" } as const;

export function actionName(type: ActionType, size: number | null): string {
  return type === "raise" && size !== null ? `Raise ${size}x` : ACTION_LABEL[type];
}

export function formatBb(bb: number): string {
  return `${Number.isInteger(bb) ? bb : bb.toFixed(1)}BB`;
}

/** 例：「BTN vs Open (CO) ＋ HJ:Open」 */
export function situationTitle(s: {
  position: Position;
  scenario: Scenario;
  villainPosition: Position | null;
  callers: Caller[];
}): string {
  const villain = s.villainPosition ? ` (${POSITION_LABEL[s.villainPosition]})` : "";
  const callers = s.callers.length
    ? ` ＋ ${s.callers.map((c) => `${POSITION_LABEL[c.position]}:${FACING_LABEL[c.facing]}`).join(", ")}`
    : "";
  return `${POSITION_LABEL[s.position]} ${SCENARIO_LABEL[s.scenario]}${villain}${callers}`;
}

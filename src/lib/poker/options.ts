import {
  POSITIONS_BY_TABLE,
  SCENARIOS,
  normalizeCallers,
  validateSituation,
  type SituationInput,
} from "./situation";
import type { Caller, Facing, Position, Scenario, TableSize } from "./types";

/** フォームの選択肢を、有効な組み合わせだけに絞るためのヘルパー */

export function availableScenarios(tableSize: TableSize, position: Position): Scenario[] {
  return SCENARIOS.filter((scenario) => {
    if (scenario === "rfi" || scenario === "limp") {
      return validateSituation({
        tableSize,
        position,
        scenario,
        villainPosition: null,
        callers: [],
      }).ok;
    }
    // 相手を 1 人でも置けるシナリオだけ表示
    return availableVillains(tableSize, position, scenario).length > 0;
  });
}

export function availableVillains(
  tableSize: TableSize,
  position: Position,
  scenario: Scenario,
): Position[] {
  if (scenario === "rfi" || scenario === "limp") return [];
  return POSITIONS_BY_TABLE[tableSize].filter(
    (villainPosition) =>
      validateSituation({ tableSize, position, scenario, villainPosition, callers: [] }).ok,
  );
}

const FACINGS: Facing[] = ["limp", "open", "3bet", "4bet", "allin"];

/** 現在の入力に追加できるコーラー候補（ポジション × facing） */
export function availableCallers(input: SituationInput): Caller[] {
  if (input.scenario === "rfi" || input.scenario === "limp" || !input.villainPosition) {
    return [];
  }
  const out: Caller[] = [];
  for (const position of POSITIONS_BY_TABLE[input.tableSize]) {
    for (const facing of FACINGS) {
      const cand: Caller = { position, facing };
      const next = normalizeCallers(input.tableSize, [...input.callers, cand]);
      if (validateSituation({ ...input, callers: next }).ok) out.push(cand);
    }
  }
  return out;
}

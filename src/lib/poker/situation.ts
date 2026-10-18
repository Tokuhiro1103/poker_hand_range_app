import type {
  ActionType,
  Caller,
  Facing,
  Position,
  Scenario,
  TableSize,
} from "./types";

/** 人数別ポジション（アクション順） */
export const POSITIONS_BY_TABLE: Record<TableSize, readonly Position[]> = {
  6: ["UTG", "HJ", "CO", "BTN", "SB", "BB"],
  8: ["UTG", "UTG1", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
  9: ["UTG", "UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
};

export const POSITION_LABEL: Record<Position, string> = {
  UTG: "UTG",
  UTG1: "UTG+1",
  UTG2: "UTG+2",
  LJ: "LJ",
  HJ: "HJ",
  CO: "CO",
  BTN: "BTN",
  SB: "SB",
  BB: "BB",
};

export const SCENARIOS: readonly Scenario[] = [
  "rfi",
  "vs_open",
  "vs_limp",
  "vs_3bet",
  "vs_4bet",
  "vs_allin",
];

const FACING_ORDER: Facing[] = ["limp", "open", "3bet", "4bet", "allin"];

export interface SituationInput {
  tableSize: TableSize;
  position: Position;
  scenario: Scenario;
  villainPosition: Position | null;
  callers: Caller[];
}

export type ValidationResult = { ok: true } | { ok: false; errors: string[] };

/** 状況ごとに選べるアクション（4.2 の目安表） */
export function allowedActionTypes(
  scenario: Scenario,
  position: Position,
): ActionType[] {
  switch (scenario) {
    case "rfi":
      // Call は「リンプ」に相当する（オープンリンプ。別の状況としては持たない）
      return ["fold", "call", "raise", "allin"];
    case "vs_open":
      return ["fold", "call", "raise", "allin"];
    case "vs_limp":
      return position === "BB"
        ? ["fold", "check", "raise", "allin"]
        : ["fold", "call", "raise", "allin"];
    case "vs_3bet":
      return ["fold", "call", "raise", "allin"];
    case "vs_4bet":
      return ["fold", "call", "allin"];
    case "vs_allin":
      return ["fold", "call"];
  }
}

/**
 * 常に含まれるアクション（ON/OFF できない）。Fold と Raise は含めない（Raise はサイズを任意に追加する）。
 * 許可されている Check / Call / All-in がそのまま該当する。
 */
export function requiredActionTypes(
  scenario: Scenario,
  position: Position,
): ("check" | "call" | "allin")[] {
  return allowedActionTypes(scenario, position).filter(
    (t): t is "check" | "call" | "allin" => t === "check" || t === "call" || t === "allin",
  );
}

/** コーラーをアクション順→facing 順に並べる（保存・一意判定用の正規形）。 */
export function normalizeCallers(tableSize: TableSize, callers: Caller[]): Caller[] {
  const order = POSITIONS_BY_TABLE[tableSize];
  return [...callers].sort(
    (a, b) =>
      order.indexOf(a.position) - order.indexOf(b.position) ||
      FACING_ORDER.indexOf(a.facing) - FACING_ORDER.indexOf(b.facing),
  );
}

/** 各コーラーが、状況の進行と矛盾しない位置・facing にいるか。 */
function callerFits(
  scenario: Scenario,
  hero: number,
  villain: number,
  caller: number,
  facing: Facing,
  size: number,
): boolean {
  switch (scenario) {
    case "vs_open":
      return facing === "open" && caller > villain && caller < hero;
    case "vs_limp":
      return facing === "limp" && caller > villain && caller < hero;
    case "vs_3bet":
      // 自分がオープナー。Open へのコールは自分と 3bet 者の間、3bet へのコールは 3bet 者より後ろ
      if (facing === "open") return caller > hero && caller < villain;
      if (facing === "3bet") return caller > villain;
      return false;
    case "vs_4bet":
      // 自分が 3bet 者、相手がオープナー兼 4bet 者
      if (facing === "open") return caller > villain && caller < hero;
      if (facing === "3bet") return caller > hero;
      if (facing === "4bet") return caller > villain && caller < hero;
      return false;
    case "vs_allin":
      if (facing === "allin") {
        // オールイン者の次から自分の手前まで（周回あり）
        const dist = (from: number, to: number) => (to - from + size) % size;
        return dist(villain, caller) > 0 && dist(villain, caller) < dist(villain, hero);
      }
      return facing !== "limp";
    default:
      return false;
  }
}

export function validateSituation(input: SituationInput): ValidationResult {
  const errors: string[] = [];
  const order = POSITIONS_BY_TABLE[input.tableSize];
  const hero = order.indexOf(input.position);
  if (hero < 0) errors.push("自分のポジションが人数に対して不正です");

  const headsOnly = input.scenario === "rfi";
  if (headsOnly) {
    if (input.position === "BB") errors.push("BBではこの状況は作れません");
    if (input.villainPosition !== null) errors.push("相手ポジションは指定できません");
    if (input.callers.length > 0) errors.push("コーラーは指定できません");
    return errors.length ? { ok: false, errors } : { ok: true };
  }

  if (input.villainPosition === null) {
    errors.push("相手ポジションが必要です");
    return { ok: false, errors };
  }
  const villain = order.indexOf(input.villainPosition);
  if (villain < 0) errors.push("相手のポジションが人数に対して不正です");
  if (hero < 0 || villain < 0) return { ok: false, errors };
  if (villain === hero) errors.push("相手と自分のポジションが同じです");

  switch (input.scenario) {
    case "vs_open":
    case "vs_limp":
    case "vs_4bet":
      if (villain > hero) errors.push("相手は自分より前のポジションである必要があります");
      break;
    case "vs_3bet":
      if (input.position === "BB") errors.push("BBはオープナーになれません");
      if (villain < hero) errors.push("相手（3bet者）は自分より後ろのポジションである必要があります");
      break;
  }

  const seen = new Set<Position>([input.position, input.villainPosition]);
  for (const c of input.callers) {
    const idx = order.indexOf(c.position);
    if (idx < 0) {
      errors.push(`コーラー ${c.position} が人数に対して不正です`);
      continue;
    }
    if (seen.has(c.position)) {
      errors.push(`コーラー ${c.position} が重複しています`);
      continue;
    }
    seen.add(c.position);
    if (!callerFits(input.scenario, hero, villain, idx, c.facing, order.length)) {
      errors.push(`コーラー ${c.position}（${c.facing}）はこのラインに合いません`);
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true };
}

/** 重複判定用の正規化キー。Situation の unique_key 列に保存する。 */
export function buildUniqueKey(
  gameType: string,
  input: SituationInput,
  stackBb: number,
  ante: boolean,
): string {
  const callers = normalizeCallers(input.tableSize, input.callers)
    .map((c) => `${c.position}:${c.facing}`)
    .join(",");
  return [
    gameType,
    input.tableSize,
    input.position,
    input.scenario,
    input.villainPosition ?? "-",
    callers || "-",
    stackBb,
    ante ? "ante" : "noante",
  ].join("|");
}

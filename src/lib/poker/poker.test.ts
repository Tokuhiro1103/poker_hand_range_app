import { describe, expect, it } from "vitest";
import { HANDS, TOTAL_COMBOS, comboCount, gridPosition, handAt } from "./hands";
import { buildCell, summarizeRange } from "./frequency";
import { compareRanges, listDiffs } from "./compare";
import {
  SCENARIOS,
  allowedActionTypes,
  normalizeCallers,
  requiredActionTypes,
  validateSituation,
  type SituationInput,
} from "./situation";
import { defaultActionItems, withRequiredActions } from "./actions-config";
import { availableScenarios } from "./options";
import { checkSituationInput } from "@/lib/situations/schema";
import type { ActionDef, CellFreq, RangeData } from "./types";

describe("hands", () => {
  it("169 種類で、コンボ合計は 1326", () => {
    expect(HANDS).toHaveLength(169);
    expect(new Set(HANDS).size).toBe(169);
    expect(HANDS.reduce((s, h) => s + comboCount(h), 0)).toBe(TOTAL_COMBOS);
  });

  it("グリッド配置：対角＝ペア、右上＝スーテッド、左下＝オフスーツ", () => {
    expect(handAt(0, 0)).toBe("AA");
    expect(handAt(0, 1)).toBe("AKs");
    expect(handAt(1, 0)).toBe("AKo");
    expect(handAt(12, 12)).toBe("22");
    expect(gridPosition("AKs")).toEqual({ row: 0, col: 1 });
    expect(gridPosition("AKo")).toEqual({ row: 1, col: 0 });
    for (const h of HANDS) {
      const { row, col } = gridPosition(h);
      expect(handAt(row, col)).toBe(h);
    }
  });
});

const raise22: ActionDef = { id: "r22", type: "raise", size: 2.2 };
const raise25: ActionDef = { id: "r25", type: "raise", size: 2.5 };
const allin: ActionDef = { id: "ai", type: "allin", size: null };
const fold: ActionDef = { id: "f", type: "fold", size: null };
const actions = [fold, raise22, raise25, allin];

describe("frequency", () => {
  it("残りは自動で Fold になる", () => {
    expect(buildCell([{ actionId: "r22", freq: 600 }], "f")).toEqual({ r22: 600, f: 400 });
    expect(buildCell([{ actionId: "r22", freq: 1000 }], "f")).toEqual({ r22: 1000 });
  });

  it("合計 100% 超過・不正値は拒否", () => {
    expect(
      buildCell([{ actionId: "r22", freq: 700 }, { actionId: "ai", freq: 400 }], "f"),
    ).toBeNull();
    expect(buildCell([{ actionId: "r22", freq: 33.3 }], "f")).toBeNull();
  });

  it("アクション別の合計コンボ（未登録ハンドは Fold に計上）", () => {
    const range: RangeData = new Map<string, CellFreq>([
      ["AA", { r22: 1000 }],
      ["AKs", { r22: 500, f: 500 }],
    ]);
    const s = summarizeRange(range, actions, "f");
    expect(s.find((x) => x.actionId === "r22")!.combos).toBe(6 + 2);
    const total = s.reduce((sum, x) => sum + x.combos, 0);
    expect(total).toBeCloseTo(TOTAL_COMBOS, 5);
  });
});

describe("compare", () => {
  const ref: RangeData = new Map([["A5s", { r22: 600, ai: 100, f: 300 }]]);
  const mine: RangeData = new Map([["A5s", { r22: 1000 }]]);

  it("4.5.1 の例：入れすぎ・ズレ 40%", () => {
    const c = compareRanges(ref, mine, actions, "f");
    const d = c.diffs.find((x) => x.hand === "A5s")!;
    expect(d.deviation).toBe(400);
    expect(d.kind).toBe("over");
    expect(d.severity).toBe("large");
  });

  it("一致率：差分が A5s のみ（4 コンボ・ズレ 40%）", () => {
    const c = compareRanges(ref, mine, actions, "f");
    expect(c.matchRate).toBeCloseTo(100 - (40 * 4) / TOTAL_COMBOS, 5);
  });

  it("同一レンジなら一致率 100%、差分一覧は空", () => {
    const c = compareRanges(ref, ref, actions, "f");
    expect(c.matchRate).toBe(100);
    expect(listDiffs(c.diffs, "deviation")).toHaveLength(0);
  });

  it("参加率が同じで内訳が違う → different", () => {
    const a: RangeData = new Map([["KK", { r22: 1000 }]]);
    const b: RangeData = new Map([["KK", { ai: 1000 }]]);
    const d = compareRanges(a, b, actions, "f").diffs.find((x) => x.hand === "KK")!;
    expect(d.kind).toBe("different");
  });

  it("Raise 合算ではサイズ違いは一致、サイズ別では差分", () => {
    const a: RangeData = new Map([["QQ", { r22: 1000 }]]);
    const b: RangeData = new Map([["QQ", { r25: 1000 }]]);
    const merged = compareRanges(a, b, actions, "f", "merged").diffs.find((x) => x.hand === "QQ")!;
    const bySize = compareRanges(a, b, actions, "f", "bySize").diffs.find((x) => x.hand === "QQ")!;
    expect(merged.severity).toBe("match");
    expect(bySize.deviation).toBe(1000);
  });

  it("差分一覧は差の大きい順に並べられる", () => {
    const a: RangeData = new Map<string, CellFreq>([
      ["AA", { r22: 1000 }],
      ["KK", { r22: 1000 }],
    ]);
    const b: RangeData = new Map<string, CellFreq>([
      ["AA", { r22: 900, f: 100 }],
      ["KK", { f: 1000 }],
    ]);
    const list = listDiffs(compareRanges(a, b, actions, "f").diffs, "deviation");
    expect(list.map((d) => d.hand)).toEqual(["KK", "AA"]);
  });
});

const base = (o: Partial<SituationInput>): SituationInput => ({
  tableSize: 9,
  position: "BTN",
  scenario: "rfi",
  villainPosition: null,
  callers: [],
  ...o,
});

describe("situation validation", () => {
  it("RFI：BB は不可、他は可", () => {
    expect(validateSituation(base({ position: "BB" })).ok).toBe(false);
    expect(validateSituation(base({ position: "SB" })).ok).toBe(true);
  });

  it("RFI に相手・コーラーは付けられない", () => {
    expect(validateSituation(base({ villainPosition: "CO" })).ok).toBe(false);
    expect(
      validateSituation(base({ callers: [{ position: "CO", facing: "open" }] })).ok,
    ).toBe(false);
  });

  it("vs Open：相手は自分より前", () => {
    expect(validateSituation(base({ scenario: "vs_open", villainPosition: "CO" })).ok).toBe(true);
    expect(
      validateSituation(base({ scenario: "vs_open", position: "CO", villainPosition: "BTN" })).ok,
    ).toBe(false);
    expect(validateSituation(base({ scenario: "vs_open", villainPosition: null })).ok).toBe(false);
  });

  it("スクイーズ：CO オープン → BTN コール → BB（vs Open ＋コーラー）", () => {
    const r = validateSituation(
      base({
        scenario: "vs_open",
        position: "BB",
        villainPosition: "CO",
        callers: [{ position: "BTN", facing: "open" }],
      }),
    );
    expect(r.ok).toBe(true);
  });

  it("コーラーが相手より前だったり、相手と重複すると不可", () => {
    const early = validateSituation(
      base({
        scenario: "vs_open",
        position: "BB",
        villainPosition: "CO",
        callers: [{ position: "UTG", facing: "open" }],
      }),
    );
    expect(early.ok).toBe(false);
    const dup = validateSituation(
      base({
        scenario: "vs_open",
        position: "BB",
        villainPosition: "CO",
        callers: [{ position: "CO", facing: "open" }],
      }),
    );
    expect(dup.ok).toBe(false);
  });

  it("vs 3bet：Open へのコールドコールと、3bet へのコールを区別できる", () => {
    const line = base({
      scenario: "vs_3bet",
      position: "UTG",
      villainPosition: "CO",
      callers: [
        { position: "HJ", facing: "open" },
        { position: "SB", facing: "3bet" },
      ],
    });
    expect(validateSituation(line).ok).toBe(true);
    const bad = base({ ...line, callers: [{ position: "HJ", facing: "3bet" }] });
    expect(validateSituation(bad).ok).toBe(false);
  });

  it("vs 4bet：相手は自分より前、vs All-in：相手は任意", () => {
    expect(
      validateSituation(base({ scenario: "vs_4bet", position: "BTN", villainPosition: "CO" })).ok,
    ).toBe(true);
    expect(
      validateSituation(base({ scenario: "vs_4bet", position: "CO", villainPosition: "BTN" })).ok,
    ).toBe(false);
    expect(
      validateSituation(base({ scenario: "vs_allin", position: "CO", villainPosition: "BTN" })).ok,
    ).toBe(true);
  });

  it("人数に存在しないポジションは不可", () => {
    expect(validateSituation(base({ tableSize: 6, position: "UTG2" })).ok).toBe(false);
  });

  it("コーラーは正規形（アクション順）に並ぶ", () => {
    const sorted = normalizeCallers(9, [
      { position: "BTN", facing: "3bet" },
      { position: "HJ", facing: "open" },
    ]);
    expect(sorted.map((c) => c.position)).toEqual(["HJ", "BTN"]);
  });

  it("Limp は状況として存在しない（SB のオープンリンプは RFI の Call で表す）", () => {
    expect(SCENARIOS as readonly string[]).not.toContain("limp");
    expect(availableScenarios(9, "SB") as string[]).not.toContain("limp");
    expect(allowedActionTypes("rfi", "SB")).toContain("call");
  });

  it("Check / Call / All-in は常に含まれる（ON/OFF しない）", () => {
    expect(requiredActionTypes("rfi", "BTN")).toEqual(["call", "allin"]);
    expect(requiredActionTypes("vs_open", "BB")).toEqual(["call", "allin"]);
    expect(requiredActionTypes("vs_limp", "BB")).toEqual(["check", "allin"]);
    expect(requiredActionTypes("vs_limp", "SB")).toEqual(["call", "allin"]);
    expect(requiredActionTypes("vs_4bet", "BTN")).toEqual(["call", "allin"]);
    expect(requiredActionTypes("vs_allin", "BTN")).toEqual(["call"]);
  });

  it("初期構成・補完：必須アクションが入り、使えないアクションは外れる", () => {
    const d = defaultActionItems("rfi", "BTN").map((a) => a.type);
    expect(d).toEqual(["call", "raise", "allin"]);
    // vs All-in に切り替えると Raise / All-in は外れ、Call だけが残る
    const kept = withRequiredActions(defaultActionItems("rfi", "BTN"), "vs_allin", "BTN");
    expect(kept.map((a) => a.type)).toEqual(["call"]);
    // 欠けた必須アクションは、元の id を引き継いで補われる
    const known = [{ id: "old-call", type: "call" as const, size: null }];
    const filled = withRequiredActions([{ type: "raise", size: 2.5 }], "rfi", "BTN", known);
    expect(filled.find((a) => a.type === "call")?.id).toBe("old-call");
    expect(filled.some((a) => a.type === "allin")).toBe(true);
  });

  it("必須アクションが欠けた入力はサーバー側の検証で拒否される", () => {
    const base = {
      gameType: "tournament" as const,
      tableSize: 9 as const,
      position: "BTN" as const,
      scenario: "rfi" as const,
      villainPosition: null,
      callers: [],
      stackBb: 20,
      ante: false,
      migrations: {},
    };
    expect(
      checkSituationInput({ ...base, actions: [{ type: "raise", size: 2.5 }] }).length,
    ).toBeGreaterThan(0);
    expect(
      checkSituationInput({
        ...base,
        actions: [
          { type: "call", size: null },
          { type: "raise", size: 2.5 },
          { type: "allin", size: null },
        ],
      }),
    ).toEqual([]);
  });

  it("選べるアクション：BB の vs Limp だけ Check", () => {
    expect(allowedActionTypes("vs_limp", "BB")).toContain("check");
    expect(allowedActionTypes("vs_limp", "SB")).not.toContain("check");
    expect(allowedActionTypes("vs_allin", "BTN")).toEqual(["fold", "call"]);
  });
});

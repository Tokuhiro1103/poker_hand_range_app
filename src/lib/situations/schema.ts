import { z } from "zod";
import {
  allowedActionTypes,
  requiredActionTypes,
  validateSituation,
  type SituationInput,
} from "@/lib/poker/situation";

const positionSchema = z.enum(["UTG", "UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"]);

export const MAX_RAISE_SIZES = 8;

export const actionItemSchema = z
  .object({
    id: z.string().uuid().optional(),
    type: z.enum(["check", "call", "raise", "allin"]),
    size: z.number().min(1.01).max(1000).nullable(),
  })
  .refine((a) => (a.type === "raise") === (a.size !== null), {
    message: "Raise のみサイズを指定します",
  });

export const situationInputSchema = z.object({
  gameType: z.enum(["tournament", "cash"]),
  tableSize: z.union([z.literal(6), z.literal(8), z.literal(9)]),
  position: positionSchema,
  scenario: z.enum(["rfi", "vs_open", "vs_limp", "vs_3bet", "vs_4bet", "vs_allin"]),
  villainPosition: positionSchema.nullable(),
  callers: z
    .array(
      z.object({
        position: positionSchema,
        facing: z.enum(["limp", "open", "3bet", "4bet", "allin"]),
      }),
    )
    .max(8),
  stackBb: z.number().min(1, "BB数は1以上").max(300, "BB数は300以下"),
  ante: z.boolean(),
  actions: z.array(actionItemSchema).max(MAX_RAISE_SIZES + 3),
  /** 削除するアクション id → 頻度の移行先（"fold" または残すアクションの id） */
  migrations: z.record(z.string(), z.string()).default({}),
  /** 新規作成時のみ：このシチュエーションの見本・マイレンジも複製する（F-28） */
  copyRangesFrom: z.string().uuid().optional(),
});

export type SituationFormInput = z.infer<typeof situationInputSchema>;

export function roundBb(bb: number): number {
  return Math.round(bb * 10) / 10;
}

/** 条件とアクション構成の整合チェック。問題なければ null、あればエラーメッセージ。 */
export function checkSituationInput(input: SituationFormInput): string[] {
  const errors: string[] = [];
  const cond: SituationInput = {
    tableSize: input.tableSize,
    position: input.position,
    scenario: input.scenario,
    villainPosition: input.villainPosition,
    callers: input.callers,
  };
  const v = validateSituation(cond);
  if (!v.ok) errors.push(...v.errors);

  if (input.gameType === "cash" && input.ante) errors.push("キャッシュではアンティは使えません");

  const allowed = allowedActionTypes(input.scenario, input.position);
  const seen = new Set<string>();
  for (const a of input.actions) {
    if (!allowed.includes(a.type)) {
      errors.push(`${a.type} はこの状況では使えません`);
      continue;
    }
    const key = a.type === "raise" ? `raise:${a.size}` : a.type;
    if (seen.has(key)) errors.push(a.type === "raise" ? `Raise ${a.size}x が重複しています` : `${a.type} が重複しています`);
    seen.add(key);
  }
  // Check / Call / All-in は常に含める（ON/OFF できない）
  for (const type of requiredActionTypes(input.scenario, input.position)) {
    if (!input.actions.some((a) => a.type === type)) {
      errors.push(`${type} は必須のアクションです`);
    }
  }
  return errors;
}

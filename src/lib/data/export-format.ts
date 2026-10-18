import { z } from "zod";
import { sanitizeCells } from "@/lib/range/sanitize";
import { buildUniqueKey, normalizeCallers, requiredActionTypes } from "@/lib/poker/situation";
import type { CellFreq } from "@/lib/poker/types";
import {
  checkSituationInput,
  roundBb,
  type SituationFormInput,
} from "@/lib/situations/schema";

export const EXPORT_APP = "range-notes";
export const EXPORT_VERSION = 1;
// Vercel の関数リクエスト本文の上限（4.5MB）に収まるよう 4MB とする
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;
export const MAX_SITUATIONS = 2000;

const position = z.enum(["UTG", "UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"]);

/**
 * エクスポート形式。DB の id は含めない。
 * レンジのセルは「ハンド → { アクションの index → 頻度(0.1%単位) }」。index は actions 配列の添字。
 */
const situationSchema = z.object({
  gameType: z.enum(["tournament", "cash"]),
  tableSize: z.union([z.literal(6), z.literal(8), z.literal(9)]),
  position,
  // "limp" は旧形式。取り込み時に rfi（Call がリンプに相当）へ読み替える
  scenario: z.enum(["rfi", "limp", "vs_open", "vs_limp", "vs_3bet", "vs_4bet", "vs_allin"]),
  villainPosition: position.nullable(),
  callers: z
    .array(z.object({ position, facing: z.enum(["limp", "open", "3bet", "4bet", "allin"]) }))
    .max(8),
  stackBb: z.number().min(1).max(300),
  ante: z.boolean(),
  actions: z
    .array(
      z.object({
        type: z.enum(["fold", "check", "call", "raise", "allin"]),
        size: z.number().min(1.01).max(1000).nullable(),
      }),
    )
    .min(1)
    .max(16),
  ranges: z
    .array(
      z.object({
        type: z.enum(["reference", "mine"]),
        cells: z.record(z.string(), z.record(z.string(), z.number())),
      }),
    )
    .max(2),
});

export const exportFileSchema = z.object({
  app: z.literal(EXPORT_APP),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
  situations: z.array(situationSchema).max(MAX_SITUATIONS),
});

export type ExportFile = z.infer<typeof exportFileSchema>;
export type ExportSituation = z.infer<typeof situationSchema>;

/** 検証・正規化済みのインポート対象 */
export interface ImportItem {
  gameType: SituationFormInput["gameType"];
  tableSize: SituationFormInput["tableSize"];
  position: SituationFormInput["position"];
  scenario: SituationFormInput["scenario"];
  villainPosition: SituationFormInput["villainPosition"];
  callers: SituationFormInput["callers"];
  stackBb: number;
  ante: boolean;
  uniqueKey: string;
  /** Fold 以外のアクション（元の index を保持） */
  actions: { origIndex: number; type: "check" | "call" | "raise" | "allin"; size: number | null }[];
  foldIndex: number;
  ranges: { type: "reference" | "mine"; cells: Record<string, CellFreq> }[];
}

export type ParseResult =
  | { ok: true; items: ImportItem[] }
  | { ok: false; errors: string[] };

const MAX_ERRORS = 10;

/** JSON 文字列を検証し、取り込み可能な形に正規化する。1 件でも不正なら全体を拒否する。 */
export function parseImport(text: string): ParseResult {
  if (text.length > MAX_IMPORT_BYTES) {
    return { ok: false, errors: ["ファイルが大きすぎます（4MBまで）"] };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["JSON として読み込めません"] };
  }
  const parsed = exportFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, MAX_ERRORS).map((i) => {
      const where = i.path.length ? `${i.path.join(".")}: ` : "";
      return `形式が不正です（${where}${i.message}）`;
    });
    return { ok: false, errors: issues };
  }

  const errors: string[] = [];
  const items: ImportItem[] = [];
  const seen = new Set<string>();

  parsed.data.situations.forEach((s, idx) => {
    const label = `#${idx + 1}`;
    const foldIndexes = s.actions.flatMap((a, i) => (a.type === "fold" ? [i] : []));
    if (foldIndexes.length !== 1) {
      errors.push(`${label}: Fold アクションがちょうど1つ必要です`);
      return;
    }
    const fileActions = s.actions.flatMap((a, i) =>
      a.type === "fold" ? [] : [{ origIndex: i, type: a.type, size: a.type === "raise" ? a.size : null }],
    );
    if (fileActions.some((a) => (a.type === "raise") !== (a.size !== null))) {
      errors.push(`${label}: Raise のみサイズを指定します`);
      return;
    }
    // 旧形式の「Limp」状況は、RFI（Call がリンプに相当）として取り込む
    const scenario = s.scenario === "limp" ? "rfi" : s.scenario;
    // Check / Call / All-in は常に含める。古いファイルで欠けているものは補う（レンジ上は未使用）
    const missing = requiredActionTypes(scenario, s.position)
      .filter((t) => !fileActions.some((a) => a.type === t))
      .map((type) => ({ origIndex: -1, type, size: null }));
    const nonFold = [...fileActions, ...missing];
    const callers = normalizeCallers(s.tableSize, s.callers);
    const stackBb = roundBb(s.stackBb);
    const input: SituationFormInput = {
      gameType: s.gameType,
      tableSize: s.tableSize,
      position: s.position,
      scenario,
      villainPosition: s.villainPosition,
      callers,
      stackBb,
      ante: s.ante,
      actions: nonFold.map((a) => ({ type: a.type, size: a.size })),
      migrations: {},
    };
    const problems = checkSituationInput(input);
    if (problems.length) {
      errors.push(`${label}: ${problems.join(" / ")}`);
      return;
    }

    const uniqueKey = buildUniqueKey(s.gameType, input, stackBb, s.ante);
    if (seen.has(uniqueKey)) {
      errors.push(`${label}: ファイル内に同じ条件のシチュエーションが重複しています`);
      return;
    }
    seen.add(uniqueKey);

    const types = s.ranges.map((r) => r.type);
    if (new Set(types).size !== types.length) {
      errors.push(`${label}: 同じ種別のレンジが重複しています`);
      return;
    }
    const validIds = new Set(s.actions.map((_, i) => String(i)));
    const ranges: ImportItem["ranges"] = [];
    for (const r of s.ranges) {
      const checked = sanitizeCells(r.cells, validIds, String(foldIndexes[0]));
      if (!checked.ok) {
        errors.push(`${label}（${r.type}）: ${checked.error}`);
        return;
      }
      ranges.push({ type: r.type, cells: checked.cells });
    }

    items.push({
      gameType: s.gameType,
      tableSize: s.tableSize,
      position: s.position,
      scenario,
      villainPosition: s.villainPosition,
      callers,
      stackBb,
      ante: s.ante,
      uniqueKey,
      actions: nonFold,
      foldIndex: foldIndexes[0],
      ranges,
    });
  });

  if (errors.length > 0) {
    const shown = errors.slice(0, MAX_ERRORS);
    if (errors.length > MAX_ERRORS) shown.push(`…ほか ${errors.length - MAX_ERRORS} 件`);
    return { ok: false, errors: shown };
  }
  return { ok: true, items };
}

/** バックアップを促すか（F-62）。一度もエクスポートしていない場合は、データがあるときだけ促す。 */
export const BACKUP_REMINDER_DAYS = 30;

export function backupReminder(
  lastExportedAt: Date | null,
  hasData: boolean,
  now: Date = new Date(),
): { show: boolean; days: number | null } {
  if (!lastExportedAt) return { show: hasData, days: null };
  const days = Math.floor((now.getTime() - lastExportedAt.getTime()) / 86_400_000);
  return { show: days >= BACKUP_REMINDER_DAYS, days };
}

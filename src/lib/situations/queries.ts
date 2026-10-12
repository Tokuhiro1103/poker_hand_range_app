import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { POSITIONS_BY_TABLE, normalizeCallers } from "@/lib/poker/situation";
import type {
  ActionType,
  Caller,
  GameType,
  Position,
  Scenario,
  TableSize,
} from "@/lib/poker/types";

export interface SituationRecord {
  id: string;
  gameType: GameType;
  tableSize: TableSize;
  position: Position;
  scenario: Scenario;
  villainPosition: Position | null;
  callers: Caller[];
  stackBb: number;
  ante: boolean;
}

export interface ActionRecord {
  id: string;
  type: ActionType;
  size: number | null;
  color: string;
  sortOrder: number;
}

function toRecord(row: typeof schema.situations.$inferSelect): SituationRecord {
  return {
    id: row.id,
    gameType: row.gameType,
    tableSize: row.tableSize as TableSize,
    position: row.position,
    scenario: row.scenario,
    villainPosition: row.villainPosition,
    callers: row.callers,
    stackBb: row.stackBb,
    ante: row.ante,
  };
}

export interface SituationFilters {
  gameType: GameType;
  position?: Position;
  scenario?: Scenario;
  stackBb?: number;
}

export interface SituationListItem extends SituationRecord {
  hasReference: boolean;
  hasMine: boolean;
}

/** 一覧（F-18）。必ず userId で絞る（F-04）。 */
export async function listSituations(
  userId: string,
  filters: SituationFilters,
): Promise<SituationListItem[]> {
  const where = [
    eq(schema.situations.userId, userId),
    eq(schema.situations.gameType, filters.gameType),
  ];
  if (filters.position) where.push(eq(schema.situations.position, filters.position));
  if (filters.scenario) where.push(eq(schema.situations.scenario, filters.scenario));
  if (filters.stackBb !== undefined) where.push(eq(schema.situations.stackBb, filters.stackBb));

  const rows = await db
    .select()
    .from(schema.situations)
    .where(and(...where))
    .orderBy(asc(schema.situations.tableSize), asc(schema.situations.stackBb));
  if (rows.length === 0) return [];

  const ranges = await db
    .select({ situationId: schema.ranges.situationId, type: schema.ranges.type })
    .from(schema.ranges)
    .where(
      inArray(
        schema.ranges.situationId,
        rows.map((r) => r.id),
      ),
    );
  const refs = new Set(ranges.filter((r) => r.type === "reference").map((r) => r.situationId));
  const mine = new Set(ranges.filter((r) => r.type === "mine").map((r) => r.situationId));

  const items = rows.map((r) => ({
    ...toRecord(r),
    hasReference: refs.has(r.id),
    hasMine: mine.has(r.id),
  }));

  // 人数 → 状況 → ポジション（アクション順）→ BB数 の順に並べる
  const scenarioRank = ["rfi", "limp", "vs_open", "vs_limp", "vs_3bet", "vs_4bet", "vs_allin"];
  return items.sort((a, b) => {
    const pa = POSITIONS_BY_TABLE[a.tableSize].indexOf(a.position);
    const pb = POSITIONS_BY_TABLE[b.tableSize].indexOf(b.position);
    return (
      a.tableSize - b.tableSize ||
      scenarioRank.indexOf(a.scenario) - scenarioRank.indexOf(b.scenario) ||
      pa - pb ||
      a.stackBb - b.stackBb
    );
  });
}

export async function getSituation(
  userId: string,
  id: string,
): Promise<{ situation: SituationRecord; actions: ActionRecord[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select()
    .from(schema.situations)
    .where(and(eq(schema.situations.id, id), eq(schema.situations.userId, userId)))
    .limit(1);
  if (!row) return null;
  const actions = await db
    .select({
      id: schema.actions.id,
      type: schema.actions.type,
      size: schema.actions.size,
      color: schema.actions.color,
      sortOrder: schema.actions.sortOrder,
    })
    .from(schema.actions)
    .where(eq(schema.actions.situationId, id))
    .orderBy(asc(schema.actions.sortOrder));
  return { situation: toRecord(row), actions };
}

/** アクションごとに、レンジ上で使われているセル数（Raise サイズ削除時の確認に使う） */
export async function getActionUsage(
  userId: string,
  situationId: string,
): Promise<Record<string, number>> {
  const rows = await db
    .select({
      actionId: schema.rangeCells.actionId,
      n: sql<number>`count(*)::int`,
    })
    .from(schema.rangeCells)
    .innerJoin(schema.actions, eq(schema.actions.id, schema.rangeCells.actionId))
    .innerJoin(schema.situations, eq(schema.situations.id, schema.actions.situationId))
    .where(and(eq(schema.actions.situationId, situationId), eq(schema.situations.userId, userId)))
    .groupBy(schema.rangeCells.actionId);
  return Object.fromEntries(rows.map((r) => [r.actionId, r.n]));
}

/** 同系列（BB数以外が同じ）のシチュエーションを BB数順に返す（F-18b / F-44） */
export async function getSiblings(
  userId: string,
  s: SituationRecord,
): Promise<{ id: string; stackBb: number }[]> {
  const rows = await db
    .select()
    .from(schema.situations)
    .where(
      and(
        eq(schema.situations.userId, userId),
        eq(schema.situations.gameType, s.gameType),
        eq(schema.situations.tableSize, s.tableSize),
        eq(schema.situations.position, s.position),
        eq(schema.situations.scenario, s.scenario),
        eq(schema.situations.ante, s.ante),
        s.villainPosition
          ? eq(schema.situations.villainPosition, s.villainPosition)
          : sql`${schema.situations.villainPosition} is null`,
      ),
    )
    .orderBy(asc(schema.situations.stackBb));
  const key = (callers: Caller[]) =>
    JSON.stringify(normalizeCallers(s.tableSize, callers));
  const mine = key(s.callers);
  return rows
    .filter((r) => key(r.callers) === mine)
    .map((r) => ({ id: r.id, stackBb: r.stackBb }));
}

export async function listStackBbValues(userId: string, gameType: GameType): Promise<number[]> {
  const rows = await db
    .selectDistinct({ stackBb: schema.situations.stackBb })
    .from(schema.situations)
    .where(and(eq(schema.situations.userId, userId), eq(schema.situations.gameType, gameType)))
    .orderBy(asc(schema.situations.stackBb));
  return rows.map((r) => r.stackBb);
}

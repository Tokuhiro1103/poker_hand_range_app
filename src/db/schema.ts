import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Caller } from "@/lib/poker/types";

export const gameTypeEnum = pgEnum("game_type", ["tournament", "cash"]);
export const positionEnum = pgEnum("position", [
  "UTG",
  "UTG1",
  "UTG2",
  "LJ",
  "HJ",
  "CO",
  "BTN",
  "SB",
  "BB",
]);
export const scenarioEnum = pgEnum("scenario", [
  "rfi",
  "limp",
  "vs_open",
  "vs_limp",
  "vs_3bet",
  "vs_4bet",
  "vs_allin",
]);
export const actionTypeEnum = pgEnum("action_type", [
  "fold",
  "check",
  "call",
  "raise",
  "allin",
]);
export const rangeTypeEnum = pgEnum("range_type", ["reference", "mine"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  /** 最終エクスポート日時。バックアップを促す表示に使う（F-62） */
  lastExportedAt: timestamp("last_exported_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** セッショントークンの SHA-256（生のトークンは Cookie のみに持つ） */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    username: text("username").notNull(),
    succeeded: boolean("succeeded").notNull(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_attempts_lookup_idx").on(t.username, t.attemptedAt)],
);

export const situations = pgTable(
  "situations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameType: gameTypeEnum("game_type").notNull().default("tournament"),
    tableSize: integer("table_size").notNull(),
    position: positionEnum("position").notNull(),
    scenario: scenarioEnum("scenario").notNull(),
    /** rfi・limp では null。一意制約で null 同士が重複しないよう、下の uniqueKey を使う */
    villainPosition: positionEnum("villain_position"),
    /** {position, facing}[]。アクション順に正規化して保存する */
    callers: jsonb("callers").$type<Caller[]>().notNull().default([]),
    stackBb: real("stack_bb").notNull(),
    ante: boolean("ante").notNull().default(false),
    /**
     * 重複判定用の正規化キー（アプリ側で組み立てて保存）。
     * 例: tournament|9|BTN|vs_open|CO|HJ:open|20|true
     */
    uniqueKey: text("unique_key").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("situations_user_unique_key").on(t.userId, t.uniqueKey),
    index("situations_user_idx").on(t.userId),
  ],
);

export const actions = pgTable(
  "actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    situationId: uuid("situation_id")
      .notNull()
      .references(() => situations.id, { onDelete: "cascade" }),
    type: actionTypeEnum("type").notNull(),
    /** raise のみ。例：2.5 */
    size: real("size"),
    color: text("color").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [index("actions_situation_idx").on(t.situationId)],
);

export const ranges = pgTable(
  "ranges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    situationId: uuid("situation_id")
      .notNull()
      .references(() => situations.id, { onDelete: "cascade" }),
    type: rangeTypeEnum("type").notNull(),
    ...timestamps,
  },
  (t) => [unique("ranges_situation_type").on(t.situationId, t.type)],
);

export const rangeCells = pgTable(
  "range_cells",
  {
    rangeId: uuid("range_id")
      .notNull()
      .references(() => ranges.id, { onDelete: "cascade" }),
    hand: text("hand").notNull(),
    actionId: uuid("action_id")
      .notNull()
      .references(() => actions.id, { onDelete: "cascade" }),
    /** 0.1% 単位の整数（0〜1000）。0 のレコードは保存しない */
    frequency: integer("frequency").notNull(),
  },
  (t) => [primaryKey({ columns: [t.rangeId, t.hand, t.actionId] })],
);

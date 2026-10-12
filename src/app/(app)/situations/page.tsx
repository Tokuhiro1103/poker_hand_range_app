import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import {
  GAME_TYPE_LABEL,
  SCENARIO_LABEL,
  formatBb,
  situationTitle,
} from "@/lib/poker/labels";
import { POSITIONS_BY_TABLE, POSITION_LABEL, SCENARIOS } from "@/lib/poker/situation";
import type { GameType, Position, Scenario } from "@/lib/poker/types";
import { listSituations, listStackBbValues } from "@/lib/situations/queries";

export const metadata = { title: "シチュエーション | Range Notes" };

const ALL_POSITIONS = Array.from(new Set(Object.values(POSITIONS_BY_TABLE).flat())) as Position[];
const ORDER: Position[] = ["UTG", "UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"];

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function SituationsPage({ searchParams }: PageProps<"/situations">) {
  const user = await requireUser();
  const sp = await searchParams;

  const gameType: GameType = one(sp.game) === "cash" ? "cash" : "tournament";
  const position = ORDER.find((p) => p === one(sp.position));
  const scenario = SCENARIOS.find((s) => s === one(sp.scenario)) as Scenario | undefined;
  const bbRaw = Number(one(sp.bb));
  const stackBb = Number.isFinite(bbRaw) && one(sp.bb) ? bbRaw : undefined;

  const [items, bbValues] = await Promise.all([
    listSituations(user.id, { gameType, position, scenario, stackBb }),
    listStackBbValues(user.id, gameType),
  ]);

  const tab = (g: GameType) =>
    `/situations?game=${g}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="inline-flex rounded-xl border border-line bg-surface p-1 text-sm">
          {(["tournament", "cash"] as const).map((g) => (
            <Link
              key={g}
              href={tab(g)}
              role="tab"
              aria-selected={g === gameType}
              className={`rounded-lg px-4 py-1.5 ${
                g === gameType ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {GAME_TYPE_LABEL[g]}
            </Link>
          ))}
        </div>
        <Link
          href={`/situations/new?game=${gameType}`}
          className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink"
        >
          ＋ 新規作成
        </Link>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="game" value={gameType} />
        <Filter label="ポジション" name="position" value={position}>
          {ALL_POSITIONS.map((p) => (
            <option key={p} value={p}>
              {POSITION_LABEL[p]}
            </option>
          ))}
        </Filter>
        <Filter label="状況" name="scenario" value={scenario}>
          {SCENARIOS.map((s) => (
            <option key={s} value={s}>
              {SCENARIO_LABEL[s]}
            </option>
          ))}
        </Filter>
        <Filter label="BB数" name="bb" value={stackBb !== undefined ? String(stackBb) : undefined}>
          {bbValues.map((b) => (
            <option key={b} value={b}>
              {formatBb(b)}
            </option>
          ))}
        </Filter>
        <button className="h-10 rounded-lg border border-line px-4 text-muted hover:text-ink">
          絞り込む
        </button>
        {(position || scenario || stackBb !== undefined) && (
          <Link href={tab(gameType)} className="h-10 content-center text-muted underline underline-offset-4">
            解除
          </Link>
        )}
      </form>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">
          <p>該当するシチュエーションがありません。</p>
          <p className="mt-1 text-sm">「新規作成」から追加してください。</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((s) => (
            <li key={s.id}>
              <Link
                href={`/situations/${s.id}`}
                className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent/60"
              >
                <span className="font-medium">{situationTitle(s)}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  <span>{s.tableSize}max</span>
                  <span>{formatBb(s.stackBb)}</span>
                  {s.ante && <span>アンティあり</span>}
                </span>
                <span className="mt-auto flex gap-2 pt-1 text-xs">
                  <Badge on={s.hasReference}>見本</Badge>
                  <Badge on={s.hasMine}>マイレンジ</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Filter({
  label,
  name,
  value,
  children,
}: {
  label: string;
  name: string;
  value: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-muted">
      {label}
      <select
        name={name}
        defaultValue={value ?? ""}
        className="h-10 min-w-28 rounded-lg border border-line bg-surface-2 px-2 text-ink"
      >
        <option value="">すべて</option>
        {children}
      </select>
    </label>
  );
}

function Badge({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 ${
        on ? "border-accent/50 text-accent" : "border-line text-muted"
      }`}
    >
      {children}
      {on ? " ✓" : " 未作成"}
    </span>
  );
}

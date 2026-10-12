import Link from "next/link";
import { notFound } from "next/navigation";
import { RangeViewer } from "@/components/range/range-viewer";
import { requireUser } from "@/lib/auth/session";
import { GAME_TYPE_LABEL, formatBb, situationTitle } from "@/lib/poker/labels";
import { getRange, parseRangeType, type RangeType } from "@/lib/range/queries";
import { toGridActions } from "@/lib/situations/grid-actions";
import { getSiblings, getSituation } from "@/lib/situations/queries";
import { CopyReferenceButton } from "./copy-reference-button";
import { DeleteButton } from "./delete-button";

const RANGE_LABEL: Record<RangeType, string> = { reference: "見本", mine: "マイレンジ" };

export default async function SituationPage({
  params,
  searchParams,
}: PageProps<"/situations/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const data = await getSituation(user.id, id);
  if (!data) notFound();
  const { situation: s, actions } = data;

  const [siblings, reference, mine] = await Promise.all([
    getSiblings(user.id, s),
    getRange(user.id, id, "reference"),
    getRange(user.id, id, "mine"),
  ]);
  const type: RangeType = parseRangeType(typeof sp.range === "string" ? sp.range : null) ?? "reference";
  const current = type === "reference" ? reference : mine;
  const gridActions = toGridActions(actions);
  // BB数を切り替えても見ている種別を保つ
  const rangeQuery = type === "mine" ? "?range=mine" : "";

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/situations" className="text-sm text-muted hover:text-ink">
          ← 一覧へ
        </Link>
        <h1 className="text-xl font-semibold">{situationTitle(s)}</h1>
        <p className="text-sm text-muted">
          {GAME_TYPE_LABEL[s.gameType]} · {s.tableSize}max · {formatBb(s.stackBb)}
          {s.ante && " · アンティあり"}
        </p>
      </div>

      <section className="flex flex-col gap-2" aria-label="BB数の切り替え">
        <h2 className="text-xs text-muted">BB数（同じ条件）</h2>
        <div className="flex flex-wrap items-center gap-2">
          {siblings.map((x) => (
            <Link
              key={x.id}
              href={`/situations/${x.id}${rangeQuery}`}
              aria-current={x.id === s.id ? "page" : undefined}
              className={`rounded-lg border px-3 py-1.5 text-sm ${
                x.id === s.id
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-line text-muted hover:text-ink"
              }`}
            >
              {formatBb(x.stackBb)}
            </Link>
          ))}
          <Link
            href={`/situations/new?from=${s.id}`}
            className="rounded-lg border border-dashed border-line px-3 py-1.5 text-sm text-muted hover:text-ink"
          >
            ＋ 別のBB数を追加
          </Link>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="inline-flex rounded-xl border border-line bg-surface p-1 text-sm">
          {(["reference", "mine"] as const).map((t) => {
            const exists = (t === "reference" ? reference : mine).exists;
            return (
              <Link
                key={t}
                role="tab"
                aria-selected={t === type}
                href={`/situations/${s.id}?range=${t}`}
                className={`rounded-lg px-4 py-1.5 ${
                  t === type ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {RANGE_LABEL[t]}
                {!exists && <span className="ml-1 text-xs">（未作成）</span>}
              </Link>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/situations/${s.id}/compare`}
            className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm hover:border-accent/60"
          >
            見本と比較
          </Link>
          {type === "mine" && reference.exists && (
            <CopyReferenceButton situationId={s.id} mineExists={mine.exists} />
          )}
          <Link
            href={`/situations/${s.id}/range/${type}`}
            className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink"
          >
            {current.exists ? "レンジを編集" : `${RANGE_LABEL[type]}を作成`}
          </Link>
        </div>
      </div>

      {current.exists ? (
        <RangeViewer actions={gridActions} cells={current.cells} />
      ) : (
        <div className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">
          <p>{RANGE_LABEL[type]}はまだ作成されていません。</p>
          <ul className="mt-4 flex flex-wrap justify-center gap-2" aria-label="このシチュエーションのアクション">
            {gridActions.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm text-ink">
                <span aria-hidden className="inline-block size-3 rounded-sm" style={{ backgroundColor: a.color }} />
                {a.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Link
          href={`/situations/${s.id}/edit`}
          className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm hover:border-accent/60"
        >
          条件・アクションを編集
        </Link>
        <DeleteButton id={s.id} />
      </div>
    </>
  );
}

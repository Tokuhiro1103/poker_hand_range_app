import Link from "next/link";
import { notFound } from "next/navigation";
import { CompareView } from "@/components/compare/compare-view";
import { requireUser } from "@/lib/auth/session";
import { GAME_TYPE_LABEL, formatBb, situationTitle } from "@/lib/poker/labels";
import { getRange } from "@/lib/range/queries";
import { toGridActions } from "@/lib/situations/grid-actions";
import { getSiblings, getSituation } from "@/lib/situations/queries";

export const metadata = { title: "比較 | Range Notes" };

export default async function ComparePage({ params }: PageProps<"/situations/[id]/compare">) {
  const user = await requireUser();
  const { id } = await params;
  const data = await getSituation(user.id, id);
  if (!data) notFound();
  const { situation: s, actions } = data;

  const [siblings, reference, mine] = await Promise.all([
    getSiblings(user.id, s),
    getRange(user.id, id, "reference"),
    getRange(user.id, id, "mine"),
  ]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/situations/${id}`} className="text-sm text-muted hover:text-ink">
          ← レンジに戻る
        </Link>
        <h1 className="text-xl font-semibold">{situationTitle(s)} の比較</h1>
        <p className="text-sm text-muted">
          {GAME_TYPE_LABEL[s.gameType]} · {s.tableSize}max · {formatBb(s.stackBb)}
          {s.ante && " · アンティあり"}
        </p>
      </div>

      {siblings.length > 1 && (
        <nav aria-label="BB数の切り替え" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">BB数</span>
          {siblings.map((x) => (
            <Link
              key={x.id}
              href={`/situations/${x.id}/compare`}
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
        </nav>
      )}

      {reference.exists && mine.exists ? (
        <CompareView
          actions={toGridActions(actions)}
          reference={reference.cells}
          mine={mine.cells}
        />
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-line p-10 text-center">
          <p className="text-muted">
            比較するには、見本とマイレンジの両方が必要です。
            {!reference.exists && !mine.exists
              ? "どちらもまだ作成されていません。"
              : !reference.exists
                ? "見本がまだ作成されていません。"
                : "マイレンジがまだ作成されていません。"}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {!reference.exists && (
              <Link
                href={`/situations/${id}/range/reference`}
                className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink"
              >
                見本を作成
              </Link>
            )}
            {!mine.exists && (
              <Link
                href={`/situations/${id}/range/mine`}
                className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm hover:border-accent/60"
              >
                マイレンジを作成
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}

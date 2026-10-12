import { notFound } from "next/navigation";
import { RangeEditor } from "@/components/range/range-editor";
import { requireUser } from "@/lib/auth/session";
import { situationTitle } from "@/lib/poker/labels";
import { getRange, parseRangeType } from "@/lib/range/queries";
import { toGridActions } from "@/lib/situations/grid-actions";
import { getSituation } from "@/lib/situations/queries";

export const metadata = { title: "レンジ編集 | Range Notes" };

export default async function EditRangePage({
  params,
}: PageProps<"/situations/[id]/range/[type]">) {
  const user = await requireUser();
  const { id, type: rawType } = await params;
  const type = parseRangeType(rawType);
  if (!type) notFound();
  const data = await getSituation(user.id, id);
  if (!data) notFound();

  const current = await getRange(user.id, id, type);
  const reference = type === "mine" ? await getRange(user.id, id, "reference") : null;
  const label = type === "reference" ? "見本" : "マイレンジ";

  return (
    <RangeEditor
      situationId={id}
      rangeType={type}
      rangeLabel={`${situationTitle(data.situation)} の${label}`}
      actions={toGridActions(data.actions)}
      initialCells={current.cells}
      referenceCells={reference?.exists ? reference.cells : undefined}
      backHref={`/situations/${id}?range=${type}`}
    />
  );
}

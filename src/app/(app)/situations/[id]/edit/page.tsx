import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import type { ActionItem } from "@/lib/poker/actions-config";
import { getActionUsage, getSituation } from "@/lib/situations/queries";
import { SituationForm } from "../../situation-form";

export const metadata = { title: "編集 | Range Notes" };

export default async function EditSituationPage({ params }: PageProps<"/situations/[id]/edit">) {
  const user = await requireUser();
  const { id } = await params;
  const data = await getSituation(user.id, id);
  if (!data) notFound();
  const usage = await getActionUsage(user.id, id);
  const { situation: s, actions } = data;

  return (
    <SituationForm
      mode="edit"
      situationId={id}
      title="条件・アクションを編集"
      usage={usage}
      initial={{
        gameType: s.gameType,
        tableSize: s.tableSize,
        position: s.position,
        scenario: s.scenario,
        villainPosition: s.villainPosition,
        callers: s.callers,
        stackBb: String(s.stackBb),
        ante: s.ante,
        actions: actions
          .filter((a) => a.type !== "fold")
          .map((a): ActionItem => ({
            id: a.id,
            type: a.type as ActionItem["type"],
            size: a.size,
          })),
      }}
    />
  );
}

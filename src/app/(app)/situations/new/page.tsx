import { requireUser } from "@/lib/auth/session";
import { defaultActionItems, type ActionItem } from "@/lib/poker/actions-config";
import { getSituation } from "@/lib/situations/queries";
import { SituationForm, type FormInitial } from "../situation-form";

export const metadata = { title: "新規作成 | Range Notes" };

export default async function NewSituationPage({ searchParams }: PageProps<"/situations/new">) {
  const user = await requireUser();
  const sp = await searchParams;
  const from = typeof sp.from === "string" ? sp.from : undefined;
  const game = sp.game === "cash" ? "cash" : "tournament";

  let initial: FormInitial;
  const source = from ? await getSituation(user.id, from) : null;
  if (source) {
    // 既存シチュエーションの条件・アクション構成を引き継ぎ、BB数だけ入力し直す（F-44）
    const { situation: s, actions } = source;
    initial = {
      gameType: s.gameType,
      tableSize: s.tableSize,
      position: s.position,
      scenario: s.scenario,
      villainPosition: s.villainPosition,
      callers: s.callers,
      stackBb: "",
      ante: s.ante,
      actions: actions
        .filter((a) => a.type !== "fold")
        .map((a): ActionItem => ({ type: a.type as ActionItem["type"], size: a.size })),
    };
  } else {
    initial = {
      gameType: game,
      tableSize: 9,
      position: "BTN",
      scenario: "rfi",
      villainPosition: null,
      callers: [],
      stackBb: game === "cash" ? "100" : "20",
      ante: false,
      actions: defaultActionItems("rfi", "BTN"),
    };
  }

  return (
    <SituationForm
      mode="create"
      initial={initial}
      copyFrom={source?.situation.id}
      title={source ? "別のBB数を追加" : "シチュエーションを作成"}
    />
  );
}

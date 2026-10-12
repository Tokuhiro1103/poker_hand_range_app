"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createSituation, updateSituation } from "@/app/actions/situations";
import {
  ACTION_COLORS,
  colorsFor,
  defaultActionItems,
  sortActionItems,
  type ActionItem,
} from "@/lib/poker/actions-config";
import {
  FACING_LABEL,
  GAME_TYPE_LABEL,
  SCENARIO_LABEL,
  actionName,
  formatBb,
} from "@/lib/poker/labels";
import { availableCallers, availableScenarios, availableVillains } from "@/lib/poker/options";
import {
  POSITIONS_BY_TABLE,
  POSITION_LABEL,
  allowedActionTypes,
  normalizeCallers,
  validateSituation,
} from "@/lib/poker/situation";
import type { Caller, GameType, Position, Scenario, TableSize } from "@/lib/poker/types";
import { MAX_RAISE_SIZES } from "@/lib/situations/schema";

export interface FormInitial {
  gameType: GameType;
  tableSize: TableSize;
  position: Position;
  scenario: Scenario;
  villainPosition: Position | null;
  callers: Caller[];
  /** 空文字なら未入力 */
  stackBb: string;
  ante: boolean;
  actions: ActionItem[];
}

const BB_PRESETS = [10, 15, 20, 25, 30, 40, 50, 100];

interface Cond {
  tableSize: TableSize;
  position: Position;
  scenario: Scenario;
  villainPosition: Position | null;
  callers: Caller[];
}

/** 条件を常に「有効な組み合わせ」に補正する */
function normalizeCond(c: Cond): Cond {
  const positions = POSITIONS_BY_TABLE[c.tableSize];
  const position = positions.includes(c.position) ? c.position : positions[0];
  const scenarios = availableScenarios(c.tableSize, position);
  const scenario = scenarios.includes(c.scenario) ? c.scenario : scenarios[0];
  const villains = availableVillains(c.tableSize, position, scenario);
  const villainPosition =
    villains.length === 0
      ? null
      : c.villainPosition && villains.includes(c.villainPosition)
        ? c.villainPosition
        : villains[0];

  // コーラーは 1 件ずつ有効か確認しながら残す
  let callers: Caller[] = [];
  for (const cand of c.callers) {
    const next = normalizeCallers(c.tableSize, [...callers, cand]);
    if (
      validateSituation({ tableSize: c.tableSize, position, scenario, villainPosition, callers: next })
        .ok
    ) {
      callers = next;
    }
  }
  return { tableSize: c.tableSize, position, scenario, villainPosition, callers };
}

export function SituationForm({
  mode,
  situationId,
  initial,
  usage,
  title,
  copyFrom,
}: {
  mode: "create" | "edit";
  situationId?: string;
  initial: FormInitial;
  /** 既存アクションごとの使用セル数（edit のみ） */
  usage?: Record<string, number>;
  title: string;
  /** 新規作成時、このシチュエーションのレンジを複製できる（F-28） */
  copyFrom?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<string[]>([]);

  const [gameType, setGameType] = useState<GameType>(initial.gameType);
  const [cond, setCond] = useState<Cond>(normalizeCond(initial));
  const [stackBb, setStackBb] = useState(initial.stackBb);
  const [ante, setAnte] = useState(initial.ante);
  const [items, setItems] = useState<ActionItem[]>(initial.actions);
  const [copyRanges, setCopyRanges] = useState(true);
  const [migrations, setMigrations] = useState<Record<string, string>>({});

  const initialActions = initial.actions;

  const scenarios = useMemo(
    () => availableScenarios(cond.tableSize, cond.position),
    [cond.tableSize, cond.position],
  );
  const villains = useMemo(
    () => availableVillains(cond.tableSize, cond.position, cond.scenario),
    [cond.tableSize, cond.position, cond.scenario],
  );
  const callerChoices = useMemo(
    () => availableCallers({ ...cond }),
    [cond],
  );

  const allowed = allowedActionTypes(cond.scenario, cond.position);

  /** 条件が変わったとき、使えなくなったアクションを外し、新規作成時は初期構成に戻す */
  function updateCond(patch: Partial<Cond>) {
    const next = normalizeCond({ ...cond, ...patch });
    setCond(next);
    if (mode === "create" && (next.scenario !== cond.scenario || next.position !== cond.position)) {
      setItems(defaultActionItems(next.scenario, next.position));
    } else {
      const ok = allowedActionTypes(next.scenario, next.position);
      setItems((cur) => cur.filter((a) => ok.includes(a.type)));
    }
  }

  function changeGameType(g: GameType) {
    setGameType(g);
    if (g === "cash") setAnte(false);
  }

  const sorted = sortActionItems(items);
  const colors = colorsFor(sorted);

  // 編集で外した既存アクション（使用中のものは移行先の選択が必要）
  const removedUsed = initialActions.filter(
    (a) => a.id && !items.some((i) => i.id === a.id) && (usage?.[a.id] ?? 0) > 0,
  );
  const keptExisting = items.filter((i) => i.id);

  function toggleType(type: "check" | "call" | "allin") {
    setItems((cur) => {
      if (cur.some((i) => i.type === type)) return cur.filter((i) => i.type !== type);
      // 再度オンにしたとき、元の id があれば復元する（頻度を失わないため）
      const orig = initialActions.find((a) => a.type === type);
      return [...cur, { type, size: null, id: orig?.id }];
    });
  }

  function addRaise() {
    setItems((cur) => {
      const raises = cur.filter((i) => i.type === "raise");
      if (raises.length >= MAX_RAISE_SIZES) return cur;
      const last = raises.at(-1)?.size ?? 2;
      return [...cur, { type: "raise", size: Math.round((last + 0.5) * 10) / 10 }];
    });
  }

  function setRaiseSize(index: number, value: number | null) {
    setItems((cur) => {
      const raiseIdxs = cur.map((it, i) => (it.type === "raise" ? i : -1)).filter((i) => i >= 0);
      const target = raiseIdxs[index];
      return cur.map((it, i) => (i === target ? { ...it, size: value } : it));
    });
  }

  function removeRaise(index: number) {
    setItems((cur) => {
      const raiseIdxs = cur.map((it, i) => (it.type === "raise" ? i : -1)).filter((i) => i >= 0);
      const target = raiseIdxs[index];
      return cur.filter((_, i) => i !== target);
    });
  }

  const stackNum = Number(stackBb);
  const stackValid = stackBb.trim() !== "" && Number.isFinite(stackNum) && stackNum >= 1 && stackNum <= 300;
  const raiseSizesValid = items.every((i) => i.type !== "raise" || (i.size !== null && i.size > 1));

  function submit() {
    setErrors([]);
    const payload = {
      gameType,
      tableSize: cond.tableSize,
      position: cond.position,
      scenario: cond.scenario,
      villainPosition: cond.villainPosition,
      callers: cond.callers,
      stackBb: stackNum,
      ante: gameType === "tournament" && ante,
      actions: items.map((i) => ({ id: i.id, type: i.type, size: i.size })),
      copyRangesFrom: mode === "create" && copyFrom && copyRanges ? copyFrom : undefined,
      migrations: Object.fromEntries(
        removedUsed.map((r) => [r.id!, migrations[r.id!] ?? "fold"]),
      ),
    };
    startTransition(async () => {
      const res =
        mode === "edit" && situationId
          ? await updateSituation(situationId, payload)
          : await createSituation(payload);
      if (res.ok) router.push(`/situations/${res.id}`);
      else setErrors(res.errors);
    });
  }

  const raiseItems = items.filter((i) => i.type === "raise");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={mode === "edit" && situationId ? `/situations/${situationId}` : "/situations"}
          className="text-sm text-muted hover:text-ink"
        >
          ← 戻る
        </Link>
        <h1 className="text-xl font-semibold">{title}</h1>
      </div>

      <Section title="ゲーム">
        <Field label="形式">
          <Segmented
            value={gameType}
            onChange={changeGameType}
            options={(["tournament", "cash"] as const).map((g) => ({
              value: g,
              label: GAME_TYPE_LABEL[g],
            }))}
          />
        </Field>
        <Field label="人数">
          <Segmented
            value={cond.tableSize}
            onChange={(v) => updateCond({ tableSize: v })}
            options={([6, 8, 9] as const).map((n) => ({ value: n, label: `${n}max` }))}
          />
        </Field>
      </Section>

      <Section title="状況">
        <Field label="自分のポジション">
          <Chips
            value={cond.position}
            onChange={(v) => updateCond({ position: v })}
            options={POSITIONS_BY_TABLE[cond.tableSize].map((p) => ({
              value: p,
              label: POSITION_LABEL[p],
            }))}
          />
        </Field>
        <Field label="状況">
          <Chips
            value={cond.scenario}
            onChange={(v) => updateCond({ scenario: v })}
            options={scenarios.map((s) => ({ value: s, label: SCENARIO_LABEL[s] }))}
          />
        </Field>
        {villains.length > 0 && (
          <Field label="相手のポジション（最後にレイズした人）">
            <Chips
              value={cond.villainPosition ?? villains[0]}
              onChange={(v) => updateCond({ villainPosition: v })}
              options={villains.map((p) => ({ value: p, label: POSITION_LABEL[p] }))}
            />
          </Field>
        )}
        {villains.length > 0 && (
          <Field label="間にコールした人（任意・複数可）">
            <div className="flex flex-col gap-2">
              {cond.callers.map((c, i) => (
                <div
                  key={`${c.position}-${c.facing}`}
                  className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm"
                >
                  <span>
                    {POSITION_LABEL[c.position]}
                    <span className="text-muted">　{FACING_LABEL[c.facing]} にコール</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateCond({ callers: cond.callers.filter((_, j) => j !== i) })
                    }
                    className="text-muted hover:text-danger"
                    aria-label={`${POSITION_LABEL[c.position]} を削除`}
                  >
                    ✕
                  </button>
                </div>
              ))}
              {callerChoices.length > 0 ? (
                <CallerAdder
                  choices={callerChoices}
                  onAdd={(c) => updateCond({ callers: [...cond.callers, c] })}
                />
              ) : (
                cond.callers.length === 0 && (
                  <p className="text-sm text-muted">この状況で追加できるコーラーはいません</p>
                )
              )}
            </div>
          </Field>
        )}
      </Section>

      <Section title="スタック">
        <Field label="BB数">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {BB_PRESETS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setStackBb(String(b))}
                  aria-pressed={stackNum === b}
                  className={`h-10 min-w-14 rounded-lg border px-3 text-sm ${
                    stackNum === b
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-line text-muted hover:text-ink"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-muted">
              自由入力
              <input
                type="number"
                inputMode="decimal"
                min={1}
                max={300}
                step={0.1}
                value={stackBb}
                onChange={(e) => setStackBb(e.target.value)}
                className="h-10 w-28 rounded-lg border border-line bg-surface-2 px-3 text-base text-ink"
              />
              BB
            </label>
            {!stackValid && stackBb !== "" && (
              <p className="text-sm text-danger">BB数は 1〜300 で入力してください</p>
            )}
          </div>
        </Field>
        {gameType === "tournament" && (
          <Field label="アンティ">
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ante}
                onChange={(e) => setAnte(e.target.checked)}
                className="size-5 accent-[var(--accent)]"
              />
              BBアンティあり
            </label>
          </Field>
        )}
      </Section>

      {mode === "create" && copyFrom && (
        <Section title="レンジ">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={copyRanges}
              onChange={(e) => setCopyRanges(e.target.checked)}
              className="size-5 accent-[var(--accent)]"
            />
            元のシチュエーションの見本・マイレンジも複製する
          </label>
          <p className="text-xs text-muted">
            Raise サイズなどアクションが一致するものは頻度を引き継ぎ、一致しないものは Fold になります。
          </p>
        </Section>
      )}

      <Section title="アクション">
        <p className="text-sm text-muted">
          見本・マイレンジで共通のアクションです。Fold は常に含まれます。
        </p>
        <Field label="使うアクション">
          <div className="flex flex-wrap gap-2">
            <Static color="#46566d">Fold</Static>
            {(["check", "call"] as const)
              .filter((t) => allowed.includes(t))
              .map((t) => (
                <ToggleChip
                  key={t}
                  on={items.some((i) => i.type === t)}
                  color={ACTION_COLORS[t]}
                  onClick={() => toggleType(t)}
                >
                  {t === "check" ? "Check" : "Call"}
                </ToggleChip>
              ))}
            {allowed.includes("allin") && (
              <ToggleChip
                on={items.some((i) => i.type === "allin")}
                color={ACTION_COLORS.allin}
                onClick={() => toggleType("allin")}
              >
                All-in
              </ToggleChip>
            )}
          </div>
        </Field>
        {allowed.includes("raise") && (
          <Field label="Raise サイズ（倍率）">
            <div className="flex flex-col gap-2">
              {raiseItems.map((r, i) => {
                const color = colors[sorted.indexOf(r)];
                return (
                  <div key={r.id ?? `new-${i}`} className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-block size-4 rounded-sm"
                      style={{ backgroundColor: color }}
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1.1}
                      step={0.1}
                      value={r.size ?? ""}
                      onChange={(e) =>
                        setRaiseSize(i, e.target.value === "" ? null : Number(e.target.value))
                      }
                      aria-label={`Raise サイズ ${i + 1}`}
                      className="h-10 w-28 rounded-lg border border-line bg-surface-2 px-3 text-base"
                    />
                    <span className="text-sm text-muted">x</span>
                    <button
                      type="button"
                      onClick={() => removeRaise(i)}
                      className="ml-1 h-10 rounded-lg border border-line px-3 text-sm text-muted hover:text-danger"
                    >
                      削除
                    </button>
                  </div>
                );
              })}
              {raiseItems.length < MAX_RAISE_SIZES && (
                <button
                  type="button"
                  onClick={addRaise}
                  className="h-10 w-fit rounded-lg border border-dashed border-line px-4 text-sm text-muted hover:text-ink"
                >
                  ＋ サイズを追加
                </button>
              )}
            </div>
          </Field>
        )}

        {removedUsed.length > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger/5 p-4">
            <p className="text-sm">
              レンジで使われているアクションを削除します。その頻度の移行先を選んでください。
            </p>
            {removedUsed.map((r) => (
              <label key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-28">
                  {actionName(r.type, r.size)}（{usage?.[r.id!]}ハンド）→
                </span>
                <select
                  value={migrations[r.id!] ?? "fold"}
                  onChange={(e) => setMigrations((m) => ({ ...m, [r.id!]: e.target.value }))}
                  className="h-10 rounded-lg border border-line bg-surface-2 px-2"
                >
                  <option value="fold">Fold に変更</option>
                  {keptExisting
                    .filter((k) => k.type === "raise" || k.type === r.type)
                    .map((k) => (
                      <option key={k.id} value={k.id}>
                        {actionName(k.type, k.size)} に統合
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {[{ type: "fold" as const, size: null }, ...sorted].map((a, i) => (
            <span
              key={i}
              className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm"
            >
              <span
                aria-hidden
                className="inline-block size-3 rounded-sm"
                style={{ backgroundColor: i === 0 ? "#46566d" : colors[i - 1] }}
              />
              {actionName(a.type, a.size)}
            </span>
          ))}
        </div>
      </Section>

      {errors.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-danger">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur">
        <p className="truncate text-sm text-muted">
          {POSITION_LABEL[cond.position]} {SCENARIO_LABEL[cond.scenario]}
          {stackValid && ` · ${formatBb(stackNum)}`}
        </p>
        <button
          type="button"
          onClick={submit}
          disabled={pending || !stackValid || !raiseSizesValid}
          className="h-11 rounded-lg bg-accent px-6 font-medium text-accent-ink disabled:opacity-50"
        >
          {pending ? "保存中…" : mode === "edit" ? "保存" : "作成"}
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-medium text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm">{label}</span>
      {children}
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex w-fit rounded-xl border border-line bg-surface-2 p-1 text-sm">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-9 rounded-lg px-4 ${
            o.value === value ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Chips<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-10 min-w-14 rounded-lg border px-3 text-sm ${
            o.value === value
              ? "border-accent bg-accent/10 text-accent"
              : "border-line text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ToggleChip({
  on,
  color,
  onClick,
  children,
}: {
  on: boolean;
  color: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-sm ${
        on ? "border-accent bg-accent/10 text-ink" : "border-line text-muted"
      }`}
    >
      <span aria-hidden className="inline-block size-3 rounded-sm" style={{ backgroundColor: color }} />
      {children}
      <span className="text-xs">{on ? "ON" : "OFF"}</span>
    </button>
  );
}

function Static({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted">
      <span aria-hidden className="inline-block size-3 rounded-sm" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

function CallerAdder({
  choices,
  onAdd,
}: {
  choices: Caller[];
  onAdd: (c: Caller) => void;
}) {
  const [key, setKey] = useState("");
  return (
    <div className="flex items-center gap-2">
      <select
        value={key}
        onChange={(e) => setKey(e.target.value)}
        aria-label="コーラーを選択"
        className="h-10 flex-1 rounded-lg border border-line bg-surface-2 px-2 text-sm"
      >
        <option value="">コーラーを選択…</option>
        {choices.map((c) => (
          <option key={`${c.position}:${c.facing}`} value={`${c.position}:${c.facing}`}>
            {POSITION_LABEL[c.position]}（{FACING_LABEL[c.facing]} にコール）
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!key}
        onClick={() => {
          const [position, facing] = key.split(":");
          onAdd({ position, facing } as Caller);
          setKey("");
        }}
        className="h-10 rounded-lg border border-line px-4 text-sm disabled:opacity-50"
      >
        追加
      </button>
    </div>
  );
}

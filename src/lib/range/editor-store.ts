import { createStore } from "zustand/vanilla";
import { buildCell, isEmptyCell, type BrushEntry } from "@/lib/poker/frequency";
import type { CellFreq } from "@/lib/poker/types";

export const MAX_HISTORY = 100;

/** 保持するセルは「Fold 100% 以外」だけ。未登録のハンドは Fold 100%。 */
export type Cells = Record<string, CellFreq>;

interface Change {
  hand: string;
  before: CellFreq | null;
  after: CellFreq | null;
}

/** 1 回のタップ or 1 回のドラッグ = 1 操作（F-29a） */
export interface Op {
  changes: Change[];
}

export interface EditorState {
  cells: Cells;
  past: Op[];
  future: Op[];
  /** 進行中のドラッグ。ハンド → 塗る前の値 */
  stroke: Map<string, CellFreq | null> | null;
  savedLen: number;
  savedOp: Op | null;

  beginStroke: () => void;
  /** brush が null なら Fold 100%（消しゴム） */
  paint: (hand: string, brush: BrushEntry[] | null) => void;
  endStroke: () => void;
  undo: () => void;
  redo: () => void;
  clearAll: () => void;
  /** 全体を別のセル集合に置き換える（見本のコピーなど）。1 操作として履歴に積む */
  replaceAll: (next: Cells) => void;
  markSaved: () => void;
}

function sameCell(a: CellFreq | null, b: CellFreq | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}

function applyChanges(cells: Cells, changes: Change[], dir: "undo" | "redo"): Cells {
  const next = { ...cells };
  for (const c of changes) {
    const v = dir === "undo" ? c.before : c.after;
    if (v) next[c.hand] = v;
    else delete next[c.hand];
  }
  return next;
}

function pushOp(past: Op[], op: Op): Op[] {
  const next = [...past, op];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

export function isDirty(s: Pick<EditorState, "past" | "savedLen" | "savedOp">): boolean {
  return s.past.length !== s.savedLen || (s.past.at(-1) ?? null) !== s.savedOp;
}

export function createEditorStore(initial: Cells, foldId: string) {
  return createStore<EditorState>()((set, get) => ({
    cells: initial,
    past: [],
    future: [],
    stroke: null,
    savedLen: 0,
    savedOp: null,

    beginStroke: () => set({ stroke: new Map() }),

    paint: (hand, brush) => {
      const { stroke, cells } = get();
      if (!stroke) return;
      const built = brush ? buildCell(brush, foldId) : null;
      const value = built && !isEmptyCell(built, foldId) ? built : null;
      const current = cells[hand] ?? null;
      if (!stroke.has(hand)) stroke.set(hand, current);
      if (sameCell(current, value)) return;
      const next = { ...cells };
      if (value) next[hand] = value;
      else delete next[hand];
      set({ cells: next });
    },

    endStroke: () => {
      const { stroke, cells, past } = get();
      if (!stroke) return;
      const changes: Change[] = [];
      for (const [hand, before] of stroke) {
        const after = cells[hand] ?? null;
        if (!sameCell(before, after)) changes.push({ hand, before, after });
      }
      if (changes.length === 0) {
        set({ stroke: null });
        return;
      }
      set({ stroke: null, past: pushOp(past, { changes }), future: [] });
    },

    undo: () => {
      const { past, future, cells } = get();
      const op = past.at(-1);
      if (!op) return;
      set({
        cells: applyChanges(cells, op.changes, "undo"),
        past: past.slice(0, -1),
        future: [...future, op],
      });
    },

    redo: () => {
      const { past, future, cells } = get();
      const op = future.at(-1);
      if (!op) return;
      set({
        cells: applyChanges(cells, op.changes, "redo"),
        past: pushOp(past, op),
        future: future.slice(0, -1),
      });
    },

    clearAll: () => get().replaceAll({}),

    replaceAll: (next) => {
      const { cells, past } = get();
      const hands = new Set([...Object.keys(cells), ...Object.keys(next)]);
      const changes: Change[] = [];
      for (const hand of hands) {
        const before = cells[hand] ?? null;
        const after = next[hand] ?? null;
        if (!sameCell(before, after)) changes.push({ hand, before, after });
      }
      if (changes.length === 0) return;
      set({ cells: { ...next }, past: pushOp(past, { changes }), future: [] });
    },

    markSaved: () => {
      const { past } = get();
      set({ savedLen: past.length, savedOp: past.at(-1) ?? null });
    },
  }));
}

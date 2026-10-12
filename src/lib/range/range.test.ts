import { describe, expect, it } from "vitest";
import { createEditorStore, isDirty, MAX_HISTORY } from "./editor-store";
import { sanitizeCells } from "./sanitize";

const FOLD = "f";
const R = "r";
const C = "c";

function stroke(store: ReturnType<typeof createEditorStore>, hands: string[], brush: { actionId: string; freq: number }[] | null) {
  const s = store.getState();
  s.beginStroke();
  for (const h of hands) store.getState().paint(h, brush);
  store.getState().endStroke();
}

describe("editor store", () => {
  it("塗ると残りは Fold になる。Fold 100% は保存対象にならない", () => {
    const store = createEditorStore({}, FOLD);
    stroke(store, ["AA"], [{ actionId: R, freq: 600 }]);
    expect(store.getState().cells.AA).toEqual({ r: 600, f: 400 });
    stroke(store, ["KK"], [{ actionId: R, freq: 1000 }]);
    expect(store.getState().cells.KK).toEqual({ r: 1000 });
    stroke(store, ["KK"], null); // 消しゴム
    expect(store.getState().cells.KK).toBeUndefined();
  });

  it("1 回のドラッグ = 1 操作。Undo / Redo で戻せる", () => {
    const store = createEditorStore({}, FOLD);
    stroke(store, ["AA", "KK", "QQ"], [{ actionId: R, freq: 1000 }]);
    expect(store.getState().past).toHaveLength(1);
    expect(Object.keys(store.getState().cells)).toHaveLength(3);

    store.getState().undo();
    expect(store.getState().cells).toEqual({});
    store.getState().redo();
    expect(Object.keys(store.getState().cells)).toHaveLength(3);
  });

  it("ドラッグ中に同じハンドを通っても、塗る前の値に戻せる", () => {
    const store = createEditorStore({ AA: { c: 1000 } }, FOLD);
    const s = store.getState();
    s.beginStroke();
    store.getState().paint("AA", [{ actionId: R, freq: 1000 }]);
    store.getState().paint("AA", [{ actionId: R, freq: 500 }]);
    store.getState().endStroke();
    store.getState().undo();
    expect(store.getState().cells.AA).toEqual({ c: 1000 });
  });

  it("変化のないドラッグは履歴に積まない。新しい操作で Redo は消える", () => {
    const store = createEditorStore({ AA: { r: 1000 } }, FOLD);
    stroke(store, ["AA"], [{ actionId: R, freq: 1000 }]);
    expect(store.getState().past).toHaveLength(0);

    stroke(store, ["KK"], [{ actionId: R, freq: 1000 }]);
    store.getState().undo();
    expect(store.getState().future).toHaveLength(1);
    stroke(store, ["QQ"], [{ actionId: C, freq: 1000 }]);
    expect(store.getState().future).toHaveLength(0);
  });

  it("全クリアも 1 操作で、Undo できる", () => {
    const store = createEditorStore({ AA: { r: 1000 }, KK: { r: 500, f: 500 } }, FOLD);
    store.getState().clearAll();
    expect(store.getState().cells).toEqual({});
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(Object.keys(store.getState().cells).sort()).toEqual(["AA", "KK"]);
  });

  it("履歴は最大 100 操作", () => {
    const store = createEditorStore({}, FOLD);
    const hands = ["AA", "KK"];
    for (let i = 0; i < MAX_HISTORY + 20; i++) {
      stroke(store, [hands[i % 2]], [{ actionId: R, freq: i % 2 === 0 ? 1000 : 500 }]);
      stroke(store, [hands[i % 2]], null);
    }
    expect(store.getState().past.length).toBe(MAX_HISTORY);
  });

  it("未保存状態の判定：保存後に変更・Undo すると dirty になる", () => {
    const store = createEditorStore({}, FOLD);
    expect(isDirty(store.getState())).toBe(false);
    stroke(store, ["AA"], [{ actionId: R, freq: 1000 }]);
    expect(isDirty(store.getState())).toBe(true);
    store.getState().markSaved();
    expect(isDirty(store.getState())).toBe(false);
    store.getState().undo();
    expect(isDirty(store.getState())).toBe(true);
    store.getState().redo();
    expect(isDirty(store.getState())).toBe(false);
  });

  it("不正な頻度（合計超過）は塗られない", () => {
    const store = createEditorStore({}, FOLD);
    stroke(store, ["AA"], [{ actionId: R, freq: 700 }, { actionId: C, freq: 500 }]);
    expect(store.getState().cells.AA).toBeUndefined();
  });
});

describe("sanitizeCells", () => {
  const ids = new Set([FOLD, R, C]);

  it("正常なデータは通り、Fold のみのハンドは落ちる", () => {
    const res = sanitizeCells({ AA: { r: 600, f: 400 }, KK: { f: 1000 }, QQ: { r: 0, c: 1000 } }, ids, FOLD);
    expect(res).toEqual({ ok: true, cells: { AA: { r: 600, f: 400 }, QQ: { c: 1000 } } });
  });

  it("合計が 100% でない／不正なハンド／他シチュエーションのアクションは拒否", () => {
    expect(sanitizeCells({ AA: { r: 900 } }, ids, FOLD).ok).toBe(false);
    expect(sanitizeCells({ XX: { r: 1000 } }, ids, FOLD).ok).toBe(false);
    expect(sanitizeCells({ AA: { zzz: 1000 } }, ids, FOLD).ok).toBe(false);
    expect(sanitizeCells({ AA: { r: 33.3, f: 966.7 } }, ids, FOLD).ok).toBe(false);
    expect(sanitizeCells({ AA: { r: -100, f: 1100 } }, ids, FOLD).ok).toBe(false);
  });
});

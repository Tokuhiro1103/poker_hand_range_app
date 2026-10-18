import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_BYTES,
  backupReminder,
  parseImport,
  type ExportFile,
} from "./export-format";

function sample(): ExportFile {
  return {
    app: "range-notes",
    version: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    situations: [
      {
        gameType: "tournament",
        tableSize: 9,
        position: "BTN",
        scenario: "rfi",
        villainPosition: null,
        callers: [],
        stackBb: 20,
        ante: false,
        actions: [
          { type: "fold", size: null },
          { type: "call", size: null },
          { type: "raise", size: 2.5 },
          { type: "allin", size: null },
        ],
        ranges: [
          {
            type: "reference",
            cells: { AA: { "2": 1000 }, KK: { "2": 600, "0": 400 }, "77": { "3": 1000 } },
          },
        ],
      },
    ],
  };
}

const parse = (f: unknown) => parseImport(JSON.stringify(f));

describe("parseImport", () => {
  it("正しいファイルは取り込める。Fold のみのハンドは落とされる", () => {
    const f = sample();
    f.situations[0].ranges[0].cells.QQ = { "0": 1000 };
    const r = parse(f);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items).toHaveLength(1);
    const item = r.items[0];
    expect(item.uniqueKey).toContain("BTN|rfi");
    expect(Object.keys(item.ranges[0].cells).sort()).toEqual(["77", "AA", "KK"]);
    expect(item.foldIndex).toBe(0);
  });

  it("JSON でない／別アプリ／バージョン違いは拒否", () => {
    expect(parseImport("{").ok).toBe(false);
    expect(parse({ ...sample(), app: "other" }).ok).toBe(false);
    expect(parse({ ...sample(), version: 2 }).ok).toBe(false);
    expect(parse({}).ok).toBe(false);
  });

  it("大きすぎるファイルは拒否", () => {
    const r = parseImport("x".repeat(MAX_IMPORT_BYTES + 1));
    expect(r.ok).toBe(false);
  });

  it("Fold がない／複数ある場合は拒否", () => {
    const none = sample();
    none.situations[0].actions = [{ type: "raise", size: 2.5 }];
    none.situations[0].ranges = [];
    expect(parse(none).ok).toBe(false);
    const two = sample();
    two.situations[0].actions.push({ type: "fold", size: null });
    expect(parse(two).ok).toBe(false);
  });

  it("状況として成立しない組み合わせは拒否（BB の RFI、キャッシュのアンティ）", () => {
    const bb = sample();
    bb.situations[0].position = "BB";
    bb.situations[0].ranges = [];
    expect(parse(bb).ok).toBe(false);
    const cash = sample();
    cash.situations[0].gameType = "cash";
    cash.situations[0].ante = true;
    cash.situations[0].ranges = [];
    expect(parse(cash).ok).toBe(false);
  });

  it("そのシナリオで使えないアクションは拒否（vs All-in に Raise）", () => {
    const f = sample();
    Object.assign(f.situations[0], { scenario: "vs_allin", villainPosition: "UTG" });
    f.situations[0].ranges = [];
    expect(parse(f).ok).toBe(false);
  });

  it("頻度の合計が100%でない／存在しないアクション index は拒否", () => {
    const sum = sample();
    sum.situations[0].ranges[0].cells.AA = { "2": 900 };
    expect(parse(sum).ok).toBe(false);
    const idx = sample();
    idx.situations[0].ranges[0].cells.AA = { "9": 1000 };
    expect(parse(idx).ok).toBe(false);
    const frac = sample();
    frac.situations[0].ranges[0].cells.AA = { "2": 333.3, "0": 666.7 };
    expect(parse(frac).ok).toBe(false);
  });

  it("不正なハンド名は拒否", () => {
    const f = sample();
    f.situations[0].ranges[0].cells.ZZ = { "2": 1000 };
    expect(parse(f).ok).toBe(false);
  });

  it("ファイル内の重複したシチュエーション／レンジ種別は拒否", () => {
    const dup = sample();
    dup.situations.push(structuredClone(dup.situations[0]));
    expect(parse(dup).ok).toBe(false);
    const rangeDup = sample();
    rangeDup.situations[0].ranges.push(structuredClone(rangeDup.situations[0].ranges[0]));
    expect(parse(rangeDup).ok).toBe(false);
  });

  it("1 件でも不正なら全体を拒否し、どの件か分かる", () => {
    const f = sample();
    const bad = structuredClone(f.situations[0]);
    bad.stackBb = 30;
    bad.position = "BB";
    bad.ranges = [];
    f.situations.push(bad);
    const r = parse(f);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain("#2");
  });

  it("コーラーはアクション順に正規化され、同条件の判定に使われる", () => {
    const a = sample();
    Object.assign(a.situations[0], {
      scenario: "vs_3bet",
      position: "UTG",
      villainPosition: "CO",
      callers: [
        { position: "SB", facing: "3bet" },
        { position: "HJ", facing: "open" },
      ],
    });
    a.situations[0].actions = [
      { type: "fold", size: null },
      { type: "call", size: null },
    ];
    a.situations[0].ranges = [];
    const r = parse(a);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.items[0].callers.map((c) => c.position)).toEqual(["HJ", "SB"]);
  });
});

describe("必須アクション（Check / Call / All-in）と旧形式", () => {
  it("旧形式の Limp 状況は RFI として取り込む", () => {
    const f = sample();
    Object.assign(f.situations[0], { scenario: "limp" });
    const r = parseImport(JSON.stringify(f));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.items[0].scenario).toBe("rfi");
      expect(r.items[0].uniqueKey).toContain("|rfi|");
    }
  });

  it("古いファイルで欠けている Call / All-in は補われる（レンジ上は未使用）", () => {
    const f = sample();
    f.situations[0].actions = [
      { type: "fold", size: null },
      { type: "raise", size: 2.5 },
    ];
    f.situations[0].ranges = [{ type: "reference", cells: { AA: { "1": 1000 } } }];
    const r = parseImport(JSON.stringify(f));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const types = r.items[0].actions.map((a) => a.type).sort();
    expect(types).toEqual(["allin", "call", "raise"]);
    // 補った分の origIndex は -1（ファイル内のどのセルからも参照されない）
    expect(r.items[0].actions.filter((a) => a.origIndex === -1)).toHaveLength(2);
    expect(Object.keys(r.items[0].ranges[0].cells)).toEqual(["AA"]);
  });
});

describe("backupReminder", () => {
  const now = new Date("2026-10-12T00:00:00Z");
  it("一度もエクスポートしていなければ、データがあるときだけ促す", () => {
    expect(backupReminder(null, true, now)).toEqual({ show: true, days: null });
    expect(backupReminder(null, false, now).show).toBe(false);
  });
  it("30日以上経過で促す", () => {
    expect(backupReminder(new Date("2026-09-13T00:00:00Z"), true, now)).toEqual({ show: false, days: 29 });
    expect(backupReminder(new Date("2026-09-12T00:00:00Z"), true, now)).toEqual({ show: true, days: 30 });
  });
});

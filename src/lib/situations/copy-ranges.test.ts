import { describe, expect, it } from "vitest";
import { mapActions } from "./copy-ranges";

const src = [
  { id: "sf", type: "fold", size: null },
  { id: "s25", type: "raise", size: 2.5 },
  { id: "s3", type: "raise", size: 3 },
  { id: "sai", type: "allin", size: null },
];

describe("mapActions", () => {
  it("種類とサイズが一致するものに対応させ、一致しないものは Fold に寄せる", () => {
    const dst = [
      { id: "df", type: "fold", size: null },
      { id: "d25", type: "raise", size: 2.5 },
      { id: "dai", type: "allin", size: null },
    ];
    const m = mapActions(src, dst);
    expect(m.get("sf")).toBe("df");
    expect(m.get("s25")).toBe("d25");
    expect(m.get("s3")).toBe("df"); // 複製先に 3x がない
    expect(m.get("sai")).toBe("dai");
  });

  it("複製先に Fold がなければエラー", () => {
    expect(() => mapActions(src, [{ id: "x", type: "raise", size: 2 }])).toThrow();
  });
});

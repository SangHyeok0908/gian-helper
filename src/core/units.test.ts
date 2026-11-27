import { describe, expect, it } from "vitest";
import type { Block } from "./types";
import { getUnitText, listUnits, setUnitText, unitKey } from "./units";

const c = { title: "제목", body: [{ type: "p", text: "가" }, { type: "table", rows: [[{ text: "a" }, { text: "b" }], [{ text: "c", colSpan: 2 }]] }] as Block[] };

describe("units", () => {
  it("lists units: title, then body in order, tables row-first", () => {
    expect(listUnits(c).map(unitKey)).toEqual(["title", "b0", "b1:0:0", "b1:0:1", "b1:1:0"]);
  });
  it("lists only the title when body is null", () => {
    expect(listUnits({ title: "t", body: null }).map(unitKey)).toEqual(["title"]);
  });
  it("reads unit text", () => {
    expect(getUnitText(c, { in: "title" })).toBe("제목");
    expect(getUnitText(c, { in: "body", block: 0 })).toBe("가");
    expect(getUnitText(c, { in: "body", block: 1, cell: [1, 0] })).toBe("c");
  });
  it("throws RangeError for missing units", () => {
    expect(() => getUnitText(c, { in: "body", block: 9 })).toThrow(RangeError);
    expect(() => getUnitText(c, { in: "body", block: 1, cell: [5, 0] })).toThrow(RangeError);
    expect(() => getUnitText(c, { in: "body", block: 1 })).toThrow(RangeError);
    expect(() => getUnitText(c, { in: "body", block: 0, cell: [0, 0] })).toThrow(RangeError);
    expect(() => getUnitText({ title: "t", body: null }, { in: "body", block: 0 })).toThrow(RangeError);
    expect(() => setUnitText(c, { in: "body", block: 9 }, "x")).toThrow(RangeError);
  });
  it("sets text on a copy and leaves the original untouched", () => {
    const c2 = setUnitText(c, { in: "body", block: 1, cell: [0, 1] }, "B");
    expect(getUnitText(c2, { in: "body", block: 1, cell: [0, 1] })).toBe("B");
    expect(getUnitText(c, { in: "body", block: 1, cell: [0, 1] })).toBe("b");
    expect(getUnitText(setUnitText(c, { in: "title" }, "새"), { in: "title" })).toBe("새");
    expect(getUnitText(setUnitText(c, { in: "body", block: 0 }, "나"), { in: "body", block: 0 })).toBe("나");
  });
});

import { describe, expect, it } from "vitest";
import { toSegments } from "./segments";

describe("toSegments", () => {
  it("splits text around a range", () => {
    expect(toSegments("가나다라", [{ start: 1, end: 3, kind: "missing" }])).toEqual([
      { text: "가", kind: null },
      { text: "나다", kind: "missing" },
      { text: "라", kind: null },
    ]);
  });
  it("returns nothing for empty text", () => {
    expect(toSegments("", [])).toEqual([]);
  });
  it("returns one plain segment without ranges", () => {
    expect(toSegments("abc", [])).toEqual([{ text: "abc", kind: null }]);
  });
  it("sorts unordered ranges and has no gaps or empty segments", () => {
    const s = toSegments("abcdef", [
      { start: 4, end: 6, kind: "leftover" },
      { start: 0, end: 2, kind: "field" },
    ]);
    expect(s).toEqual([
      { text: "ab", kind: "field" },
      { text: "cd", kind: null },
      { text: "ef", kind: "leftover" },
    ]);
    expect(s.map((x) => x.text).join("")).toBe("abcdef");
  });
  it("handles adjacent ranges", () => {
    expect(
      toSegments("abcd", [
        { start: 0, end: 2, kind: "field" },
        { start: 2, end: 4, kind: "missing" },
      ]),
    ).toEqual([
      { text: "ab", kind: "field" },
      { text: "cd", kind: "missing" },
    ]);
  });
});

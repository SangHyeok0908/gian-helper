import { describe, expect, it } from "vitest";
import type { Block, TableBlock } from "./types";
import { canEditRow, deleteRow, insertRowAfter, replaceParagraph, setCellText } from "./draftEdit";

const make = (): Block[] => [
  { type: "p", text: "  가. 대상" },
  {
    type: "table",
    rows: [
      [
        { text: "항목", header: true },
        { text: "금액", header: true },
      ],
      [{ text: "합계", colSpan: 2 }],
      [{ text: "a" }, { text: "b" }],
    ],
  },
];

describe("draftEdit", () => {
  it("replaceParagraph splits on newlines and deletes on empty text", () => {
    const body = make();
    expect(replaceParagraph(body, 0, "한 줄\n두 줄").slice(0, 2)).toEqual([
      { type: "p", text: "한 줄" },
      { type: "p", text: "두 줄" },
    ]);
    expect(replaceParagraph(body, 0, "").length).toBe(1);
  });
  it("setCellText changes only the target cell", () => {
    const out = setCellText(make(), 1, [2, 1], "z");
    expect((out[1] as TableBlock).rows[2]).toEqual([{ text: "a" }, { text: "z" }]);
    expect((out[1] as TableBlock).rows[0]).toEqual((make()[1] as TableBlock).rows[0]);
  });
  it("insertRowAfter copies the cell structure without header/rowSpan and with empty text", () => {
    const body = make();
    expect((insertRowAfter(body, 1, 1)[1] as TableBlock).rows[2]).toEqual([
      { text: "", colSpan: 2 },
    ]);
    expect((insertRowAfter(body, 1, 0)[1] as TableBlock).rows[1]).toEqual([
      { text: "" },
      { text: "" },
    ]);
    const t: Block[] = [{ type: "table", rows: [[{ text: "a", rowSpan: 2, header: true }]] }];
    expect((insertRowAfter(t, 0, 0)[0] as TableBlock).rows[1]).toEqual([{ text: "" }]);
  });
  it("deleteRow removes a row, or the whole table when it is the only row", () => {
    expect((deleteRow(make(), 1, 0)[1] as TableBlock).rows.length).toBe(2);
    expect(deleteRow([{ type: "table", rows: [[{ text: "x" }]] }], 0, 0)).toEqual([]);
  });
  it("canEditRow rejects rows touched by a rowSpan", () => {
    expect(canEditRow(make()[1] as TableBlock, 1)).toBe(true);
    const span: TableBlock = {
      type: "table",
      rows: [[{ text: "a", rowSpan: 2 }, { text: "b" }], [{ text: "c" }], [{ text: "d" }]],
    };
    expect(canEditRow(span, 0)).toBe(false);
    expect(canEditRow(span, 1)).toBe(false);
    expect(canEditRow(span, 2)).toBe(true);
  });
  it("never mutates its input", () => {
    const body = make();
    const snapshot = JSON.stringify(body);
    replaceParagraph(body, 0, "a\nb");
    replaceParagraph(body, 0, "");
    setCellText(body, 1, [0, 0], "x");
    insertRowAfter(body, 1, 1);
    deleteRow(body, 1, 0);
    deleteRow([body[1]], 0, 0);
    expect(JSON.stringify(body)).toBe(snapshot);
  });
});

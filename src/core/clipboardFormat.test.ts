import { describe, expect, it } from "vitest";
import type { Block } from "./types";
import { bodyToHtml, bodyToMarkdown, bodyToPlain } from "./clipboardFormat";

const body: Block[] = [
  { type: "p", text: "  가. 대상: <1학년> & 2학년" },
  {
    type: "table",
    rows: [
      [
        { text: "항목", header: true },
        { text: "금액", header: true },
      ],
      [{ text: "합계", colSpan: 2 }],
      [{ text: "a|b" }, { text: "1\t2\n3" }],
    ],
  },
];

describe("bodyToHtml", () => {
  it("escapes text, keeps indentation and emits table markup", () => {
    const html = bodyToHtml(body);
    expect(html).toContain("<p>&nbsp;&nbsp;가. 대상: &lt;1학년&gt; &amp; 2학년</p>");
    expect(html).toContain('<table border="1" style="border-collapse:collapse">');
    expect(html).toContain("<th>항목</th>");
    expect(html).toContain('<td colspan="2">합계</td>');
  });
  it("escapes quotes, turns line breaks into <br>, and omits span 1", () => {
    const html = bodyToHtml([
      { type: "table", rows: [[{ text: 'a"b\nc', colSpan: 1, rowSpan: 2 }]] },
    ]);
    expect(html).toContain('<td rowspan="2">a&quot;b<br>c</td>');
    expect(html).not.toContain("colspan");
  });
  it("keeps interior double spaces and empty paragraphs when pasted", () => {
    const html = bodyToHtml([
      { type: "p", text: "붙임  운영 계획서 1부.  끝." },
      { type: "p", text: "" },
      { type: "p", text: "가" },
    ]);
    expect(html).toBe("<p>붙임&nbsp; 운영 계획서 1부.&nbsp; 끝.</p>\n<p>&nbsp;</p>\n<p>가</p>");
  });
  it("keeps space runs and leading spaces on every line of a cell", () => {
    const html = bodyToHtml([{ type: "table", rows: [[{ text: "a   b\n  c" }]] }]);
    expect(html).toContain("<td>a&nbsp;&nbsp; b<br>&nbsp;&nbsp;c</td>");
  });
});

describe("bodyToPlain", () => {
  it("uses tabs between cells and newlines between rows", () => {
    expect(bodyToPlain(body)).toBe("  가. 대상: <1학년> & 2학년\n항목\t금액\n합계\na|b\t1 2 3");
  });
});

describe("bodyToMarkdown", () => {
  it("builds a table with header row, escaped pipes and padded merged cells", () => {
    expect(bodyToMarkdown(body)).toContain(
      "| 항목 | 금액 |\n| --- | --- |\n| 합계 |  |\n| a\\|b | 1 2 3 |",
    );
  });
  it("keeps paragraphs as-is and pads short rows to the widest row", () => {
    const md = bodyToMarkdown([
      { type: "p", text: "본문" },
      { type: "table", rows: [[{ text: "a" }, { text: "b" }, { text: "c" }], [{ text: "x" }]] },
    ]);
    expect(md).toBe("본문\n\n| a | b | c |\n| --- | --- | --- |\n| x |  |  |");
  });
});

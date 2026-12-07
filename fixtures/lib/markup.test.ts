import { describe, expect, it } from "vitest";
import { validateContent } from "../../src/core/dataFile";
import { hackathon } from "../authoring/reference";
import { buildContent, buildDocument } from "./markup";

describe("buildDocument(hackathon)", () => {
  const d = buildDocument(hackathon);

  it("strips markup from title and paragraphs", () => {
    expect(d.title).toBe("2025학년도 2학기 AI 해커톤 운영 계획");
    expect(d.body![1]).toEqual({
      type: "p",
      text: "2025학년도 2학기 AI 해커톤을 다음과 같이 운영하고자 합니다.",
    });
    expect(d.body![8]).toEqual({ type: "p", text: "붙임  운영 계획서 1부.  끝." });
  });

  it("computes ordered field spans, including table cells", () => {
    expect(d.fields.find((f) => f.key === "schoolYear")!.spans).toEqual([
      { in: "title", start: 0, end: 4 },
      { in: "body", block: 0, start: 7, end: 11 },
      { in: "body", block: 1, start: 0, end: 4 },
    ]);
    expect(d.fields.find((f) => f.key === "budget")!.spans).toEqual([
      { in: "body", block: 5, start: 12, end: 22 },
      { in: "body", block: 6, cell: [3, 1], start: 0, end: 10 },
    ]);
    expect(d.fields.find((f) => f.key === "budget")!.original).toBe("1,200,000원");
  });

  it("replaces masks with their tokens and records positions", () => {
    expect(d.body![7]).toEqual({ type: "p", text: "  마. 담당 교사: ○○○" });
    expect(d.masks).toEqual([{ in: "body", block: 7, start: 12, end: 15, category: "name" }]);
  });

  it("keeps table cell attributes", () => {
    expect(d.body![6]).toMatchObject({ type: "table" });
    const rows = (d.body![6] as { rows: unknown[][] }).rows;
    expect(rows[0][0]).toEqual({ text: "항목", header: true });
    expect(rows[3][0]).toEqual({ text: "합계", colSpan: 2 });
    expect(rows[3][1]).toEqual({ text: "1,200,000원" });
  });

  it("produces valid content with empty vector", () => {
    expect(validateContent(d, "d-0001")).toEqual([]);
    expect(d.vector).toBe("");
  });
});

describe("buildContent", () => {
  const f = [{ key: "a", kind: "text" as const, label: "가", fill: "input" as const }];

  it("throws on an undeclared key", () => {
    expect(() => buildContent({ fields: [], title: "{{x|1}}", body: [] })).toThrow();
  });

  it("throws when the same key has different values", () => {
    expect(() => buildContent({ fields: f, title: "{{a|1}}", body: ["{{a|2}}"] })).toThrow();
  });

  it("omits declared but unused fields and returns empty masks", () => {
    const c = buildContent({ fields: f, title: "제목", body: null });
    expect(c.fields).toEqual([]);
    expect(c.masks).toEqual([]);
    expect(c.body).toBeNull();
  });
});

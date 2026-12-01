import { describe, expect, it } from "vitest";
import { instructorFees } from "../../../fixtures/authoring/instructorFees";
import fixture from "../../../fixtures/dist/gian-sample-2026-11.json";
import { rawContent } from "../../../fixtures/lib/markup";
import { getUnitText } from "../units";
import { MASK_TOKENS, type Block, type DataFile } from "../types";
import { detectFields } from "./field";
import { detectPii } from "./pii";

const p = (text: string): Block => ({ type: "p", text });
const fee = rawContent(instructorFees[0]); // d-0015

describe("detectPii", () => {
  it("finds the PII of the fictional fee document", () => {
    expect(detectPii(fee, []).map((c) => [c.loc.in === "body" && c.loc.block, c.category, c.text])).toEqual([
      [3, "name", "김가상"], [3, "phone", "010-1234-5678"], [7, "account", "123-456-789012"], [7, "name", "김가상"]]);
  });
  it("masking every candidate reproduces the masked fixture body", () => {
    const doc = (fixture as unknown as DataFile).documents.find((d) => d.id === "d-0015")!;
    const body = (fee.body as Block[]).map((b) => (b.type === "p" ? { ...b } : b));
    for (const c of detectPii(fee, []).sort((a, b) => (b.loc.start - a.loc.start))) {
      if (c.loc.in !== "body") continue;
      const blk = body[c.loc.block];
      if (blk.type !== "p") continue;
      blk.text = blk.text.slice(0, c.loc.start) + MASK_TOKENS[c.category] + blk.text.slice(c.loc.end);
    }
    expect(body).toEqual(doc.body);
  });
  it("finds name, address and rrn", () => {
    expect(detectPii({ title: "", body: [p("담당 교사: 김가상"), p("주소: 가상특별시 가상구 가상로 12"), p("주민 000101-3000000")] }, [])
      .map((c) => c.category)).toEqual(["name", "address", "rrn"]);
  });
  it("ignores role words without a colon", () => {
    expect(detectPii({ title: "강사 수당 지급 품의", body: [p("강사의 수당을 지급")] }, [])).toEqual([]);
  });
  it("finds names from the list", () => {
    expect(detectPii({ title: "", body: [p("협조: 이가상 선생님")] }, ["이가상"]).map((c) => c.text)).toEqual(["이가상"]);
  });
  it("finds email and labeled account, and drops overlaps", () => {
    const r = detectPii({ title: "", body: [p("a.b@x.kr 입금 계좌 1234567890123")] }, []);
    expect(r.map((c) => [c.category, c.text])).toEqual([["email", "a.b@x.kr"], ["account", "1234567890123"]]);
    expect(detectPii({ title: "", body: [p("010-1234-5678")] }, []).map((c) => c.category)).toEqual(["phone"]);
  });
  it("locates candidates in table cells with ranges", () => {
    const content = { title: "", body: [{ type: "table", rows: [[{ text: "x 02-123-4567" }]] }] as Block[] };
    const [c] = detectPii(content, []);
    expect(c.loc).toEqual({ in: "body", block: 0, cell: [0, 0], start: 2, end: 13 });
    expect(getUnitText(content, c.loc).slice(c.loc.start, c.loc.end)).toBe(c.text);
  });
});

describe("detectFields", () => {
  it("detects school year, datetime and text lines", () => {
    expect(detectFields({ title: "2025학년도 AI 해커톤 운영 계획", body: [p("  가. 일시: 2025. 9. 12.(금) 13:00~17:00"), p("  다. 대상: 1~2학년 희망 학생 40명")] })).toEqual([
      { loc: { in: "title", start: 0, end: 4 }, kind: "schoolYear", label: "학년도", text: "2025" },
      { loc: { in: "body", block: 0, start: 9, end: 36 }, kind: "datetime", label: "일시", text: "2025. 9. 12.(금) 13:00~17:00" },
      { loc: { in: "body", block: 1, start: 9, end: 24 }, kind: "text", label: "대상", text: "1~2학년 희망 학생 40명" },
    ]);
  });
  it("detects amounts in table cells", () => {
    const r = detectFields({ title: "", body: [{ type: "table", rows: [[{ text: "1,200,000원" }]] }] });
    expect(r).toEqual([{ loc: { in: "body", block: 0, cell: [0, 0], start: 0, end: 10 }, kind: "amount", label: "금액", text: "1,200,000원" }]);
  });
  it("keeps only schoolYear when a line value contains one", () => {
    const r = detectFields({ title: "", body: [p("1. 관련: 2025학년도 학교교육계획")] });
    expect(r.map((c) => [c.kind, c.text])).toEqual([["schoolYear", "2025"]]);
  });
  it("uses the line name as label for a single-pattern value", () => {
    const r = detectFields({ title: "", body: [p("  라. 지급액: 230,000원")] });
    expect(r.map((c) => [c.kind, c.label, c.text])).toEqual([["amount", "지급액", "230,000원"]]);
  });
});

import { describe, expect, it } from "vitest";
import { SEARCH } from "../../config";
import type { GianDocument } from "../types";
import { flattenBody, passageText, queryText } from "./docText";
import { keywordScore, normalize } from "./keyword";
import { cosine } from "./vector";
import { buildIndex, rankDocuments } from "./rank";

const idx = (texts: string[]) => texts.map((t, i) => ({ id: `d${i}`, text: t, vector: null }));
const v = (x: number, y: number) => new Float32Array([x, y]);
const five = idx([
  "AI 해커톤 운영 계획",
  "AI 해커톤 결과 보고",
  "코딩 캠프 운영 계획",
  "강사 수당 지급 품의",
  "물품 구입 품의",
]);

describe("document text", () => {
  it("flattens paragraphs with newlines and table cells with spaces", () => {
    expect(
      flattenBody([
        { type: "p", text: "가" },
        { type: "table", rows: [[{ text: "a" }, { text: "b" }]] },
      ]),
    ).toBe("가\na b");
    expect(flattenBody(null)).toBe("");
  });
  it("builds passage and query text", () => {
    expect(passageText({ title: "제목", body: null })).toBe("passage: 제목\n");
    expect(
      passageText({
        title: "제목",
        body: [{ type: "p", text: "가".repeat(SEARCH.bodyChars + 10) }],
      }),
    ).toBe(`passage: 제목\n${"가".repeat(SEARCH.bodyChars)}`);
    expect(queryText("  해커톤 ")).toBe("query: 해커톤");
  });
});

describe("keyword score", () => {
  it("normalizes to NFC, lowercase, without spaces and punctuation", () => {
    expect(normalize("AI, 해커톤!  운영.")).toBe("ai해커톤운영");
    expect(normalize("한")).toBe("한");
  });
  it("scores bigram overlap", () => {
    expect(keywordScore("AI 해커톤 운영", "2025학년도 AI 해커톤 운영 계획")).toBe(1);
    expect(keywordScore("해커톤", "진로 특강 결과 보고")).toBe(0);
    expect(keywordScore("", "문서")).toBe(0);
    expect(keywordScore("   ", "문서")).toBe(0);
    expect(keywordScore("강", "강사 수당")).toBe(1);
    expect(keywordScore("강", "수당")).toBe(0);
  });
});

describe("cosine", () => {
  it("computes cosine similarity", () => {
    expect(cosine(v(1, 0), v(0, 1))).toBe(0);
    expect(cosine(v(1, 0), v(2, 0))).toBeCloseTo(1);
    expect(cosine(v(0, 0), v(1, 0))).toBe(0);
  });
});

describe("buildIndex", () => {
  const doc = (vector: string): GianDocument => ({
    id: "x",
    title: "제목",
    body: [{ type: "p", text: "본문" }],
    fields: [],
    schoolYear: 2025,
    typeId: "t",
    vector,
  });
  it("joins title and body, and decodes vectors only when asked", () => {
    const b64 = btoa(String.fromCharCode(...new Uint8Array(new Float32Array(384).fill(1).buffer)));
    const [withVec] = buildIndex([doc(b64)], true);
    expect(withVec.text).toBe("제목\n본문");
    expect(withVec.vector).toHaveLength(384);
    expect(buildIndex([doc(b64)], false)[0].vector).toBeNull();
  });
});

describe("rankDocuments", () => {
  it("ranks by keyword score when there are no vectors", () => {
    const out = rankDocuments({ query: "AI 해커톤 운영 계획", queryVector: null, index: five });
    expect(out.mode).toBe("keyword");
    expect(out.hits[0]).toMatchObject({ docId: "d0", level: "high" });
    expect(out.hits.length).toBeGreaterThanOrEqual(3);
    expect(out.hits.length).toBeLessThanOrEqual(5);
  });
  it("returns noMatch for unrelated, blank or empty-index cases", () => {
    expect(rankDocuments({ query: "급식실 방역", queryVector: null, index: five })).toMatchObject({
      hits: [],
      noMatch: true,
    });
    expect(rankDocuments({ query: " ", queryVector: null, index: five })).toMatchObject({
      hits: [],
      noMatch: true,
    });
    expect(rankDocuments({ query: "해커톤", queryVector: null, index: [] })).toMatchObject({
      hits: [],
      noMatch: true,
    });
  });
  it("uses semantic mode when query and all documents have vectors", () => {
    const sem = [
      { id: "a", text: "전혀 다른 글자", vector: v(1, 0) },
      { id: "b", text: "코딩 대회", vector: v(0, 1) },
    ];
    const out = rankDocuments({ query: "코딩 대회", queryVector: v(1, 0), index: sem });
    expect(out).toMatchObject({ mode: "semantic", hits: [{ docId: "a" }, { docId: "b" }] });
    expect(out.hits[0].score).toBeCloseTo(SEARCH.semanticWeight);
  });
  it("falls back to keyword mode when any document lacks a vector", () => {
    const mixed = [
      { id: "a", text: "코딩 대회", vector: v(1, 0) },
      { id: "b", text: "코딩 대회 결과", vector: null },
    ];
    expect(rankDocuments({ query: "코딩 대회", queryVector: v(1, 0), index: mixed }).mode).toBe(
      "keyword",
    );
  });
  it("caps at maxResults and fills up to minResults with lower-ranked documents", () => {
    const many = idx(Array.from({ length: 8 }, () => "해커톤 운영"));
    const capped = rankDocuments({ query: "해커톤 운영", queryVector: null, index: many });
    expect(capped.hits.map((h) => h.docId)).toEqual(["d0", "d1", "d2", "d3", "d4"]);
    const filled = rankDocuments({
      query: "해커톤 운영",
      queryVector: null,
      index: idx(["해커톤 운영", "무관한 글", "다른 글", "또 다른 글"]),
    });
    expect(filled.hits).toHaveLength(SEARCH.minResults);
    expect(filled.hits[0].level).toBe("high");
    expect(filled.hits[1].level).toBe("medium");
  });
});

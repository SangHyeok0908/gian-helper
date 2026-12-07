import { describe, expect, it } from "vitest";
import { EMBEDDING } from "../config";
import {
  decodeVector,
  embeddingMatches,
  encodeVector,
  formatDataVersion,
  parseDataFile,
  validateContent,
  type ParseResult,
} from "./dataFile";
import type { Content, DataFile } from "./types";

const vec = encodeVector(new Float32Array([0.5, -0.25, 1]));

function minimal(): DataFile {
  return {
    format: "gian-data",
    formatVersion: 1,
    dataVersion: "2026-11",
    school: "시험학교",
    createdAt: "2026-11-25T09:00:00+09:00",
    embedding: { model: "m", dtype: "q8", dim: 3, encoding: "base64-float32le", textRule: "v1" },
    docTypes: [
      {
        id: "t1",
        name: "계획",
        template: { title: "제목", body: [{ type: "p", text: "본문" }], fields: [] },
      },
    ],
    documents: [
      {
        id: "d1",
        schoolYear: 2025,
        typeId: "t1",
        vector: vec,
        title: "2025 행사",
        body: [
          { type: "p", text: "일시: 2025년" },
          { type: "table", rows: [[{ text: "합계" }, { text: "1,000원" }]] },
          { type: "p", text: "담당: ○○○" },
        ],
        fields: [
          {
            key: "y",
            kind: "schoolYear",
            label: "학년도",
            fill: "auto",
            original: "2025",
            spans: [
              { in: "title", start: 0, end: 4 },
              { in: "body", block: 0, start: 4, end: 8 },
            ],
          },
          {
            key: "amt",
            kind: "amount",
            label: "금액",
            fill: "input",
            original: "1,000원",
            spans: [{ in: "body", block: 1, cell: [0, 1], start: 0, end: 6 }],
          },
        ],
        masks: [{ in: "body", block: 2, start: 4, end: 7, category: "name" }],
      },
    ],
  };
}

const codes = (r: ParseResult) => (r.ok ? [] : r.errors.map((e) => e.code));
const doc = (m: DataFile) => m.documents[0]!;

describe("parseDataFile", () => {
  it("accepts a valid file", () => {
    const r = parseDataFile(minimal());
    expect(r.ok).toBe(true);
  });
  it("rejects non-objects and foreign files", () => {
    expect(codes(parseDataFile("문자열"))).toEqual(["not-json-object"]);
    expect(codes(parseDataFile(null))).toEqual(["not-json-object"]);
    expect(codes(parseDataFile([]))).toEqual(["not-json-object"]);
    expect(codes(parseDataFile({ hello: 1 }))).toEqual(["not-gian-data"]);
  });
  it("rejects a newer formatVersion with a refresh hint", () => {
    const r = parseDataFile({ ...minimal(), formatVersion: 2 });
    expect(codes(r)).toEqual(["newer-version"]);
    if (!r.ok) expect(r.errors[0]!.message).toContain("웹페이지를 새로 고친 뒤 다시 시도해 주세요");
  });
  it("reports invalid-shape and skips semantic checks", () => {
    const m = minimal() as unknown as Record<string, unknown>;
    m.school = 3;
    expect(codes(parseDataFile(m))).toEqual(["invalid-shape"]);
  });
  it("flags a span beyond the text length", () => {
    const m = minimal();
    doc(m).fields[0]!.spans[0] = { in: "title", start: 5, end: 40 };
    expect(codes(parseDataFile(m))).toEqual(["span-out-of-range"]);
  });
  it("flags a span pointing at a missing unit", () => {
    const m = minimal();
    doc(m).fields[0]!.spans[0] = { in: "body", block: 9, start: 0, end: 4 };
    expect(codes(parseDataFile(m))).toEqual(["span-out-of-range"]);
  });
  it("flags a span whose text differs from original", () => {
    const m = minimal();
    doc(m).fields[0]!.spans[1] = { in: "body", block: 0, start: 3, end: 7 };
    expect(codes(parseDataFile(m))).toEqual(["span-mismatch"]);
  });
  it("flags overlapping spans in the same unit", () => {
    const m = minimal();
    m.documents[0]!.title = "2025";
    doc(m).fields.push({
      key: "y2",
      kind: "text",
      label: "x",
      fill: "input",
      original: "2025",
      spans: [{ in: "title", start: 0, end: 4 }],
    });
    expect(codes(parseDataFile(m))).toEqual(["span-overlap"]);
  });
  it("allows adjacent spans in the same unit", () => {
    const m = minimal();
    m.documents[0]!.title = "20252025";
    doc(m).fields[0]!.spans = [
      { in: "title", start: 0, end: 4 },
      { in: "title", start: 4, end: 8 },
    ];
    doc(m).fields[0]!.spans.push({ in: "body", block: 0, start: 4, end: 8 });
    expect(codes(parseDataFile(m))).toEqual([]);
  });
  it("flags a mask whose text differs from its token", () => {
    const m = minimal();
    doc(m).masks = [{ in: "body", block: 2, start: 0, end: 3, category: "name" }];
    expect(codes(parseDataFile(m))).toEqual(["mask-mismatch"]);
  });
  it("flags duplicate ids, unknown types and bad vectors", () => {
    const m = minimal();
    m.documents.push({ ...doc(m) });
    expect(codes(parseDataFile(m))).toEqual(["duplicate-id"]);
    const m2 = minimal();
    doc(m2).typeId = "nope";
    expect(codes(parseDataFile(m2))).toEqual(["unknown-type"]);
    const m3 = minimal();
    doc(m3).vector = encodeVector(new Float32Array([1, 2]));
    expect(codes(parseDataFile(m3))).toEqual(["bad-vector"]);
    const m4 = minimal();
    doc(m4).vector = "!!not base64!!";
    expect(codes(parseDataFile(m4))).toEqual(["bad-vector"]);
  });
  it("accepts a document with a null body", () => {
    const m = minimal();
    doc(m).body = null;
    doc(m).fields = [];
    doc(m).masks = [];
    expect(parseDataFile(m).ok).toBe(true);
  });
  it("validates docType templates too", () => {
    const m = minimal();
    m.docTypes[0]!.template.fields = [
      {
        key: "k",
        kind: "text",
        label: "l",
        fill: "input",
        original: "없음",
        spans: [{ in: "title", start: 0, end: 2 }],
      },
    ];
    const r = parseDataFile(m);
    expect(codes(r)).toEqual(["span-mismatch"]);
    if (!r.ok) expect(r.errors[0]!.path).toContain("docTypes[0].template");
  });
  it("counts positions in UTF-16 code units (emoji)", () => {
    const c = (start: number, end: number): Content => ({
      title: "🎉2025 행사",
      body: null,
      masks: [],
      fields: [
        {
          key: "y",
          kind: "schoolYear",
          label: "학년도",
          fill: "auto",
          original: "2025",
          spans: [{ in: "title", start, end }],
        },
      ],
    });
    expect(validateContent(c(2, 6), "x")).toEqual([]);
    expect(validateContent(c(1, 5), "x").map((e) => e.code)).toEqual(["span-mismatch"]);
  });
});

describe("vectors and helpers", () => {
  it("round-trips a vector", () => {
    const v = new Float32Array([0.5, -0.25, 1]);
    expect(Array.from(decodeVector(encodeVector(v), 3))).toEqual([0.5, -0.25, 1]);
  });
  it("throws RangeError on length mismatch", () => {
    expect(() => decodeVector(encodeVector(new Float32Array([0.5, -0.25, 1])), 384)).toThrow(
      RangeError,
    );
  });
  it("checks the embedding against config", () => {
    expect(embeddingMatches({ ...EMBEDDING, encoding: "base64-float32le" })).toBe(true);
    expect(embeddingMatches({ ...EMBEDDING, encoding: "base64-float32le", dim: 3 })).toBe(false);
    expect(embeddingMatches({ ...EMBEDDING, encoding: "base64-float32le", textRule: "v2" })).toBe(
      false,
    );
  });
  it("formats the data version", () => {
    expect(formatDataVersion("2026-11")).toBe("2026년 11월 버전");
    expect(formatDataVersion("2026-03")).toBe("2026년 3월 버전");
  });
});

describe("error messages are plain Korean", () => {
  const messages = (r: ParseResult) => (r.ok ? [] : r.errors.map((e) => e.message));
  const plain = (m: string) => {
    expect(m).not.toMatch(/documents\[|docTypes\[|fields\[|spans\[|masks\[/);
    expect(m.replace(/[0-9]/g, "")).not.toMatch(/[A-Za-z]/);
  };
  it("invalid-shape has no library text; location stays in path", () => {
    const m = minimal() as unknown as Record<string, unknown>;
    m.school = 3;
    const r = parseDataFile(m);
    messages(r).forEach(plain);
    if (!r.ok) expect(r.errors[0]!.path).toBe("school");
  });
  it("semantic errors name the document, not code paths", () => {
    const cases: DataFile[] = [];
    const a = minimal();
    doc(a).fields[0]!.spans[0] = { in: "title", start: 5, end: 40 };
    cases.push(a);
    const b = minimal();
    doc(b).fields[0]!.spans[1] = { in: "body", block: 0, start: 3, end: 7 };
    cases.push(b);
    const c = minimal();
    c.documents[0]!.title = "2025";
    doc(c).fields.push({
      key: "y2",
      kind: "text",
      label: "겹침",
      fill: "input",
      original: "2025",
      spans: [{ in: "title", start: 0, end: 4 }],
    });
    cases.push(c);
    const d = minimal();
    doc(d).masks = [{ in: "body", block: 2, start: 0, end: 3, category: "name" }];
    cases.push(d);
    const e = minimal();
    e.documents.push({ ...doc(e) });
    cases.push(e);
    const f = minimal();
    doc(f).typeId = "nope";
    cases.push(f);
    const g = minimal();
    doc(g).vector = encodeVector(new Float32Array([1]));
    cases.push(g);
    for (const x of cases) {
      const ms = messages(parseDataFile(x));
      expect(ms.length).toBeGreaterThan(0);
      ms.forEach((m) => expect(m).not.toMatch(/documents\[|docTypes\[|fields\[|spans\[|masks\[/));
    }
    expect(messages(parseDataFile(b))[0]).toContain("「2025 행사」");
  });
});

import { describe, expect, it } from "vitest";
import { encodeVector, parseDataFile, validateContent } from "../../src/core/dataFile";
import queries from "../queries.json";
import { assembleDataFile, docTypes, documents } from "./index";

describe("synthetic documents", () => {
  it("has 36 unique documents in the planned mix", () => {
    expect(documents).toHaveLength(36);
    expect(new Set(documents.map((d) => d.id)).size).toBe(36);
    for (const [typeId, n] of [
      ["event-plan", 14],
      ["instructor-fee", 12],
      ["result-report", 10],
    ] as const) {
      expect(documents.filter((d) => d.typeId === typeId)).toHaveLength(n);
    }
    expect(new Set(documents.map((d) => d.schoolYear))).toEqual(new Set([2024, 2025]));
  });

  it("has 4 list-only documents with a docNumber", () => {
    const listOnly = documents.filter((d) => d.body === null);
    expect(listOnly).toHaveLength(4);
    for (const d of listOnly) expect(d.docNumber).toBeTruthy();
  });

  it("has tables in at least 10 documents, 3 or more with merged cells", () => {
    const tabled = documents.filter((d) => d.body?.some((b) => b.type === "table"));
    expect(tabled.length).toBeGreaterThanOrEqual(10);
    const merged = tabled.filter((d) =>
      d.body!.some(
        (b) => b.type === "table" && b.rows.some((r) => r.some((c) => c.colSpan || c.rowSpan)),
      ),
    );
    expect(merged.length).toBeGreaterThanOrEqual(3);
  });

  it("passes content validation and carries subject/schoolYear fields", () => {
    for (const d of documents) expect(validateContent(d, d.id)).toEqual([]);
    for (const d of documents.filter((d) => d.body)) {
      expect(d.fields.some((f) => f.kind === "subject")).toBe(true);
      expect(d.fields.some((f) => f.kind === "schoolYear")).toBe(true);
      expect(
        d.fields.filter((f) => ["datetime", "count", "amount", "text"].includes(f.kind)).length,
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it("mentions the subject exactly once in every title", () => {
    for (const d of documents) {
      const subject = d.fields.find((x) => x.kind === "subject")!;
      expect(d.title.split(subject.original).length - 1, d.title).toBe(1);
    }
  });

  it("masks instructor-fee names, accounts and phones, and never names the school", () => {
    for (const d of documents.filter((d) => d.typeId === "instructor-fee" && d.body)) {
      const cats = new Set((d.masks ?? []).map((m) => m.category));
      expect(cats).toEqual(new Set(["name", "account", "phone"]));
    }
    expect(JSON.stringify(documents)).not.toContain("가상고등학교");
  });

  it("has a template per type with subject, auto schoolYear and 2+ input fields", () => {
    expect(docTypes.map((t) => t.id)).toEqual(["event-plan", "instructor-fee", "result-report"]);
    for (const t of docTypes) {
      const f = t.template.fields;
      expect(f.some((x) => x.kind === "subject")).toBe(true);
      expect(f.find((x) => x.kind === "schoolYear")?.fill).toBe("auto");
      expect(
        f.filter((x) => x.fill === "input" && x.kind !== "subject").length,
      ).toBeGreaterThanOrEqual(2);
      for (const x of f) expect(x.original.trim()).not.toBe("");
    }
  });
});

describe("assembleDataFile", () => {
  const vectors = documents.map(() => encodeVector(new Float32Array(384)));

  it("builds a valid data file", () => {
    const file = assembleDataFile(vectors);
    expect(parseDataFile(file).ok).toBe(true);
    expect(file.school).toBe("가상고등학교");
    expect(file.dataVersion).toBe("2026-11");
    expect(file.documents[5].vector).toBe(vectors[5]);
  });

  it("rejects a vector count mismatch", () => {
    expect(() => assembleDataFile(vectors.slice(1))).toThrow();
  });
});

describe("test queries", () => {
  const ids = new Set(documents.map((d) => d.id));

  it("has 35 queries, 5 unanswerable, all relevant ids existing", () => {
    expect(queries).toHaveLength(35);
    expect(queries.filter((q) => q.relevant.length === 0)).toHaveLength(5);
    for (const q of queries) for (const id of q.relevant) expect(ids.has(id)).toBe(true);
  });

  it("does not copy a document title verbatim", () => {
    const titles = new Set(documents.map((d) => d.title));
    for (const q of queries) expect(titles.has(q.query)).toBe(false);
  });
});

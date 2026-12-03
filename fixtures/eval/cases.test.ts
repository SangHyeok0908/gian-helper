import { describe, expect, it } from "vitest";
import fixture from "../dist/gian-sample-2026-11.json";
import { caseDraft, countTerms, EVAL_MIN_CASES, type EvalCase } from "../../src/core/evalMetrics";
import type { GianDocument } from "../../src/core/types";
import casesJson from "./cases.json";

const cases = casesJson as EvalCase[];
const docs = fixture.documents as unknown as GianDocument[];
const typeOf = (c: EvalCase) => docs.find((d) => d.id === c.docId)!.typeId;

describe("측정 사례", () => {
  it("사례는 20건 이상이고 세 유형을 모두 다룬다", () => {
    expect(cases.length).toBeGreaterThanOrEqual(EVAL_MIN_CASES);
    expect(new Set(cases.map(typeOf)).size).toBe(3);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });
  it.each(cases)("$id: 본문과 주제가 있고, oldTerms가 치환 초안에 실제로 있다", (c) => {
    const doc = docs.find((d) => d.id === c.docId)!;
    expect(doc.body).not.toBeNull();
    expect(doc.fields.find((f) => f.kind === "subject")!.original).not.toBe(c.newSubject);
    const { draft } = caseDraft(doc, c);
    for (const t of c.oldTerms) expect(countTerms(draft, [t])).toBeGreaterThan(0);
  });
  it("oldTerms가 있는 사례가 10건 이상", () => {
    expect(cases.filter((c) => c.oldTerms.length > 0).length).toBeGreaterThanOrEqual(10);
  });
});

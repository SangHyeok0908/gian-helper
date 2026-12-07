import { describe, expect, it } from "vitest";
import fixture from "../../fixtures/dist/gian-sample-2026-11.json";
import {
  caseDraft,
  countTerms,
  EVAL_SCHOOL_YEAR,
  judge,
  type EvalCase,
  type EvalRow,
} from "./evalMetrics";
import type { Draft, GianDocument } from "./types";

describe("countTerms", () => {
  it("countTerms는 글자 단위마다 겹치지 않게 센다", () => {
    const draft: Draft = {
      title: "AI 융합교실 안내",
      body: [
        { type: "p", text: "AI 융합교실에서 AI 융합교실로 이동" },
        { type: "table", rows: [[{ text: "항목" }, { text: "AI 융합교실" }]] },
      ],
    };
    expect(countTerms(draft, ["AI 융합교실"])).toBe(4);
    expect(countTerms({ title: "aaaa", body: [] }, ["aa"])).toBe(2);
    expect(countTerms(draft, [])).toBe(0);
    expect(countTerms(draft, ["없는 말"])).toBe(0);
  });
});

describe("caseDraft", () => {
  const doc = (fixture.documents as unknown as GianDocument[]).find((d) => d.id === "d-0001")!;
  const c: EvalCase = {
    id: "t",
    docId: "d-0001",
    request: "코딩 캠프 운영 계획",
    newSubject: "코딩 캠프",
    oldTerms: [],
  };
  it("caseDraft는 주제를 확정하고 학년도를 2026으로 둔다", () => {
    expect(EVAL_SCHOOL_YEAR).toBe(2026);
    const result = caseDraft(doc, c);
    expect(result.subjectChanged).toBe(true);
    expect(result.newSubject).toBe("코딩 캠프");
    expect(result.draft.title).toContain("2026학년도");
    expect(result.draft.title).toContain("코딩 캠프");
  });
  it("values로 다른 입력란을 채운다", () => {
    const filled = caseDraft(doc, { ...c, values: { place: "컴퓨터실" } });
    expect(filled.draft.title).toContain("코딩 캠프");
  });
});

describe("judge", () => {
  const row = (o: Partial<EvalRow>): EvalRow => ({
    caseId: "c",
    modelId: "m",
    leftoverBefore: 2,
    leftoverAfter: 1,
    applied: [],
    discarded: 0,
    wrongIds: [],
    ms: 1000,
    ...o,
  });
  const twenty = Array.from({ length: 20 }, () => row({}));
  it("통과 판정", () => {
    expect(judge(twenty).pass).toBe(true);
    expect(judge(twenty.slice(1)).checks.enoughCases).toBe(false);
    expect(judge(twenty.slice(1)).pass).toBe(false);
    expect(judge([...twenty.slice(1), row({ wrongIds: [1] })]).checks.noWrong).toBe(false);
    expect(judge(twenty.map((r) => ({ ...r, leftoverAfter: 2 }))).checks.fewerLeftovers).toBe(
      false,
    );
    expect(judge([...twenty.slice(1), row({ ms: 30_001 })])).toMatchObject({
      slowCases: 1,
      checks: { withinTime: false },
    });
    expect(
      judge([...twenty.slice(1), row({ error: "timeout", ms: 30_000 })]).checks.withinTime,
    ).toBe(false);
  });
  it("합계를 센다", () => {
    expect(judge(twenty)).toMatchObject({
      cases: 20,
      wrong: 0,
      leftoverBefore: 40,
      leftoverAfter: 20,
      slowCases: 0,
    });
  });
  it("limits로 기준을 바꿀 수 있다", () => {
    expect(judge(twenty.slice(0, 3), { minCases: 3, timeLimitMs: 500 }).checks).toMatchObject({
      enoughCases: true,
      withinTime: false,
    });
  });
});

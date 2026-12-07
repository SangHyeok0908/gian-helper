import { describe, expect, it } from "vitest";
import { hackathon } from "../../fixtures/authoring/reference";
import { buildDocument } from "../../fixtures/lib/markup";
import { unitKey } from "./units";
import { review, summarize, tablesToRecheck } from "./review";
import { initialValues, substitute, type Source } from "./substitute";
import type { Block } from "./types";

describe("review", () => {
  const src = buildDocument(hackathon) as Source;
  const base = {
    ...initialValues(src.fields),
    datetime: "2026. 12. 11.(금) 13:00~17:00",
    audience: "1~2학년 희망 학생 48명",
  };
  const r = substitute(src, { values: base, subjectConfirmed: true, schoolYear: 2026 });
  const unconfirmed = substitute(src, { values: base, subjectConfirmed: false, schoolYear: 2026 });

  it("counts unfilled items and mask tokens", () => {
    expect(summarize(review(r.draft, r.leftovers))).toEqual({ missing: 3, leftover: 0 });
  });

  it("counts leftover values of the past document", () => {
    expect(summarize(review(unconfirmed.draft, unconfirmed.leftovers))).toEqual({
      missing: 3,
      leftover: 2,
    });
  });

  it("locates a finding inside a table cell", () => {
    const f = review(r.draft, r.leftovers).find(
      (x) => x.unit.in === "body" && "cell" in x.unit && x.unit.cell,
    )!;
    expect(f).toMatchObject({
      kind: "missing",
      unit: { in: "body", block: 6, cell: [3, 1] },
      start: 0,
      end: 7,
    });
  });

  it("finds past values the teacher typed back into the draft", () => {
    const edited = {
      ...r.draft,
      body: [{ type: "p", text: "일시는 2025. 9. 12.(금) 13:00~17:00" } as Block],
    };
    expect(review(edited, r.leftovers).map((x) => x.kind)).toEqual(["leftover"]);
  });

  it("does not flag a past value that lies inside a newly entered value", () => {
    const s = substitute(src, {
      values: { ...base, subject: "겨울 AI 해커톤", budget: "11,200,000원" },
      subjectConfirmed: true,
      schoolYear: 2026,
    });
    expect(s.accepted).toEqual(expect.arrayContaining(["겨울 AI 해커톤", "11,200,000원", "2026"]));
    expect(s.leftovers).toEqual(expect.arrayContaining(["AI 해커톤", "1,200,000원"]));
    expect(review(s.draft, s.leftovers, s.accepted).filter((f) => f.kind === "leftover")).toEqual(
      [],
    );
    const edited = {
      ...s.draft,
      body: [...s.draft.body, { type: "p", text: "예산 1,200,000원, AI 해커톤 진행" } as Block],
    };
    const left = review(edited, s.leftovers, s.accepted).filter((f) => f.kind === "leftover");
    expect(left.map((f) => [f.unit, f.text])).toEqual([
      [{ in: "body", block: s.draft.body.length }, "1,200,000원"],
      [{ in: "body", block: s.draft.body.length }, "AI 해커톤"],
    ]);
  });

  it("uses UTF-16 positions after an emoji", () => {
    expect(review({ title: "🎉 [확인 필요]", body: [] }, [])[0]).toMatchObject({
      start: 3,
      end: 10,
    });
  });

  it("ignores empty leftover strings", () => {
    expect(review({ title: "a", body: [] }, [""])).toEqual([]);
  });

  it("reports every occurrence in ascending order", () => {
    const f = review({ title: "x 2025 y 2025", body: [] }, ["2025"]);
    expect(f.map((x) => x.start)).toEqual([2, 9]);
  });

  it("keeps the longer leftover when leftovers overlap", () => {
    const f = review({ title: "2025. 9. 12.", body: [] }, ["2025", "2025. 9. 12."]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: "leftover", start: 0, end: 12 });
  });

  it("keeps missing when it overlaps a leftover", () => {
    const f = review({ title: "가 [확인 필요]", body: [] }, ["확인"]);
    expect(f.map((x) => x.kind)).toEqual(["missing"]);
  });

  describe("numbers computed from a changed value", () => {
    const values = { ...base, budget: "1,200,000원" };
    const s = substitute(src, { values, subjectConfirmed: true, schoolYear: 2026 });

    it("collects numbers with 원 or 명 from changed values that the new value lacks", () => {
      expect(s.staleNumbers).toEqual(["40명"]);
      expect(r.staleNumbers).toEqual(expect.arrayContaining(["40명", "1,200,000원"]));
    });

    it("keeps a number that the new value still contains", () => {
      const same = substitute(src, {
        values: { ...values, audience: "1~2학년 학생 40명" },
        subjectConfirmed: true,
        schoolYear: 2026,
      });
      expect(same.staleNumbers).toEqual([]);
    });

    it("counts an emptied value as changed", () => {
      const empty = substitute(src, {
        values: { ...values, audience: "" },
        subjectConfirmed: true,
        schoolYear: 2026,
      });
      expect(empty.staleNumbers).toEqual(["40명"]);
    });

    it("flags the number in a table cell that is not a field", () => {
      const left = review(s.draft, s.leftovers, s.accepted, s.staleNumbers).filter(
        (f) => f.kind === "leftover",
      );
      expect(left).toEqual([
        {
          kind: "leftover",
          unit: { in: "body", block: 6, cell: [1, 1] },
          start: 9,
          end: 12,
          text: "40명",
        },
      ]);
    });

    it("does not flag a longer number that ends with the same digits", () => {
      const text = "140명, 1,140명, 40명의";
      expect(review({ title: text, body: [] }, [], [], ["40명"]).map((f) => f.start)).toEqual([
        text.indexOf("40명의"),
      ]);
      expect(review({ title: "11,200,000원", body: [] }, [], [], ["1,200,000원"])).toEqual([]);
    });
  });

  describe("tablesToRecheck", () => {
    const draft = {
      title: "",
      body: [
        { type: "p", text: "30명" },
        { type: "table", rows: [[{ text: "간식비" }, { text: "5,000원 × 30명" }]] },
        { type: "table", rows: [[{ text: "일정" }, { text: "09:00~10:00" }]] },
      ] as Block[],
    };

    it("lists tables holding a number with 원 or 명 when a number went stale", () => {
      expect(tablesToRecheck(draft, ["30명"])).toEqual([1]);
    });

    it("lists nothing when no number went stale", () => {
      expect(tablesToRecheck(draft, [])).toEqual([]);
    });
  });

  it("orders findings by unit then start", () => {
    const f = review({ title: "○○○ 2025", body: [{ type: "p", text: "2025 [확인 필요]" }] }, [
      "2025",
    ]);
    expect(f.map((x) => [x.unit.in, x.start])).toEqual([
      ["title", 0],
      ["title", 4],
      ["body", 0],
      ["body", 5],
    ]);
  });

  it("자동 교체는 적용한 글자 단위의 replace에만 표시하고, 미입력·과거 값이 겹치면 그쪽을 남긴다", () => {
    const draft = {
      title: "코딩 캠프 계획",
      body: [{ type: "p" as const, text: "코딩 캠프 [확인 필요]" }],
    };
    const f = review(
      draft,
      [],
      [],
      [],
      [{ id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0"] }],
    );
    expect(f.map((x) => [x.kind, unitKey(x.unit), x.text])).toEqual([
      ["auto", "b0", "코딩 캠프"],
      ["missing", "b0", "[확인 필요]"],
    ]);
    expect(summarize(f)).toEqual({ missing: 1, leftover: 0 });
  });
});

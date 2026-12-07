import { describe, expect, it } from "vitest";
import { hackathon } from "../../fixtures/authoring/reference";
import { buildDocument } from "../../fixtures/lib/markup";
import { initialValues, substitute, type Source } from "./substitute";
import type { Draft } from "./types";

const texts = (d: Draft, idx: number[]) =>
  idx.map((i) => {
    const b = d.body[i];
    if (b.type !== "p") throw new Error("not a paragraph");
    return b.text;
  });
const cell = (d: Draft, block: number, row: number, col: number) => {
  const b = d.body[block];
  if (b.type !== "table") throw new Error("not a table");
  return b.rows[row][col].text;
};

describe("substitute", () => {
  const src = buildDocument(hackathon) as Source;
  const base = {
    ...initialValues(src.fields),
    datetime: "2026. 12. 11.(금) 13:00~17:00",
    audience: "1~2학년 희망 학생 48명",
  };

  it("initialValues keeps the subject and blanks other input fields", () => {
    expect(initialValues(src.fields)).toEqual({
      subject: "AI 해커톤",
      datetime: "",
      audience: "",
      budget: "",
    });
  });

  it("replaces fields, marks missing values and reports leftovers", () => {
    const r = substitute(src, { values: base, subjectConfirmed: true, schoolYear: 2026 });
    expect(r.draft.title).toBe("2026학년도 2학기 AI 해커톤 운영 계획");
    expect(texts(r.draft, [0, 1, 2, 3, 5])).toEqual([
      "1. 관련: 2026학년도 학교교육계획",
      "2026학년도 2학기 AI 해커톤을 다음과 같이 운영하고자 합니다.",
      "  가. 일시: 2026. 12. 11.(금) 13:00~17:00",
      "  나. 대상: 1~2학년 희망 학생 48명",
      "  라. 소요 예산: [확인 필요]",
    ]);
    expect(cell(r.draft, 6, 3, 1)).toBe("[확인 필요]");
    expect(cell(r.draft, 6, 1, 1)).toBe("5,000원 × 40명");
    expect(r.leftovers).toEqual(
      expect.arrayContaining([
        "2025",
        "2025. 9. 12.(금) 13:00~17:00",
        "1~2학년 희망 학생 40명",
        "1,200,000원",
      ]),
    );
    expect(r.leftovers).not.toContain("AI 해커톤");
    expect(new Set(r.leftovers).size).toBe(r.leftovers.length);
    expect(r.subjectChanged).toBe(false);
  });

  it("lists the accepted new values, not missing or unchanged ones", () => {
    const r = substitute(src, { values: base, subjectConfirmed: false, schoolYear: 2026 });
    expect([...r.accepted].sort()).toEqual(
      ["1~2학년 희망 학생 48명", "2026", "2026. 12. 11.(금) 13:00~17:00"].sort(),
    );
  });

  it("lists every value written into the draft, unchanged ones too, but not missing ones or an unconfirmed subject", () => {
    const same = { ...base, audience: "1~2학년 희망 학생 40명" };
    const confirmed = substitute(src, { values: same, subjectConfirmed: true, schoolYear: 2026 });
    expect([...confirmed.written].sort()).toEqual(
      ["1~2학년 희망 학생 40명", "2026", "2026. 12. 11.(금) 13:00~17:00", "AI 해커톤"].sort(),
    );
    expect(confirmed.accepted).not.toContain("1~2학년 희망 학생 40명");
    const unconfirmed = substitute(src, {
      values: same,
      subjectConfirmed: false,
      schoolYear: 2026,
    });
    expect(unconfirmed.written).not.toContain("AI 해커톤");
  });

  it("flags an unconfirmed unchanged subject", () => {
    const r = substitute(src, { values: base, subjectConfirmed: false, schoolYear: 2026 });
    expect(r.leftovers).toContain("AI 해커톤");
  });

  it("applies a changed subject with particle fixing", () => {
    const r = substitute(src, {
      values: { ...base, subject: "코딩 캠프" },
      subjectConfirmed: false,
      schoolYear: 2026,
    });
    expect(r.draft.title).toBe("2026학년도 2학기 코딩 캠프 운영 계획");
    expect(texts(r.draft, [1])).toEqual([
      "2026학년도 2학기 코딩 캠프를 다음과 같이 운영하고자 합니다.",
    ]);
    expect(r).toMatchObject({
      subjectChanged: true,
      oldSubject: "AI 해커톤",
      newSubject: "코딩 캠프",
    });
    expect(r.leftovers).toContain("AI 해커톤");
  });

  it("treats an empty subject as missing, not changed", () => {
    const r = substitute(src, {
      values: { ...base, subject: "  " },
      subjectConfirmed: true,
      schoolYear: 2026,
    });
    expect(r.draft.title).toBe("2026학년도 2학기 [확인 필요] 운영 계획");
    expect(r).toMatchObject({ subjectChanged: false, newSubject: null, oldSubject: "AI 해커톤" });
  });

  it("sanitises values and does not mutate the source", () => {
    const odd = substitute(src, {
      values: { ...base, audience: " <b>1학년</b>\t&\n30명 " },
      subjectConfirmed: true,
      schoolYear: 2026,
    });
    expect(texts(odd.draft, [3])).toEqual(["  나. 대상: <b>1학년</b> & 30명"]);
    expect(odd.draft.body.length).toBe(src.body.length);
    expect(src.body[0]).toEqual({ type: "p", text: "1. 관련: 2025학년도 학교교육계획" });
    expect(src.title).toBe("2025학년도 2학기 AI 해커톤 운영 계획");
  });

  it("fixes particles from the original text when spans are strictly adjacent", () => {
    const adjacent: Source = {
      title: "A을 진행",
      body: [{ type: "p", text: "AB" }],
      fields: [
        {
          key: "place",
          kind: "text",
          label: "장소",
          fill: "input",
          original: "A",
          spans: [
            { in: "title", start: 0, end: 1 },
            { in: "body", block: 0, start: 0, end: 1 },
          ],
        },
        {
          key: "zone",
          kind: "text",
          label: "구역",
          fill: "input",
          original: "B",
          spans: [{ in: "body", block: 0, start: 1, end: 2 }],
        },
      ],
    };
    const r = substitute(adjacent, {
      values: { place: "강당", zone: "가 구역" },
      subjectConfirmed: true,
      schoolYear: 2026,
    });
    expect(r.draft.body[0]).toEqual({ type: "p", text: "강당가 구역" });
    expect(r.draft.title).toBe("강당을 진행");
  });

  it("reports the old school year when the document has no schoolYear field", () => {
    const plain: Source = {
      title: "제목",
      body: [{ type: "p", text: "본문" }],
      fields: [],
      schoolYear: 2025,
    };
    expect(
      substitute(plain, { values: {}, subjectConfirmed: true, schoolYear: 2026 }).leftovers,
    ).toEqual(["2025"]);
    expect(
      substitute(plain, { values: {}, subjectConfirmed: true, schoolYear: 2025 }).leftovers,
    ).toEqual([]);
  });
});

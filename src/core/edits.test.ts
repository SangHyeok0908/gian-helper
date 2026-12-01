import { describe, it, expect } from "vitest";
import { parseEdits, applyEdits, revertEdit, liveEdits, autoReplaceTopic, type ProposedEdit, type DiscardReason } from "./edits";
import { getUnitText, setUnitText } from "./units";
import type { Draft, TableBlock } from "./types";
import type { SubstituteResult } from "./substitute";

const draft: Draft = {
  title: "2026학년도 코딩 캠프 운영 계획",
  body: [
    { type: "p", text: "해커톤 참가 학생은 [확인 필요]까지 신청합니다." },
    { type: "p", text: "  가. 장소: AI 융합교실" },
    { type: "p", text: "붙임  운영 계획서 1부.  끝." },
    { type: "table", rows: [[{ text: "항목" }, { text: "금액" }], [{ text: "해커톤 간식비" }, { text: "200,000원" }]] },
  ],
};
const winter: Draft = { ...draft, body: [{ type: "p", text: "겨울 AI 해커톤 참가 학생은 [확인 필요]까지 신청합니다." }, ...draft.body.slice(1)] };

describe("parseEdits", () => {
  it("울타리와 생각 단계를 벗기고, 문자열 쌍만 쓴다", () => {
    expect(parseEdits('```json\n{"edits":[{"find":"a","replace":"b"}]}\n```')).toEqual({ edits: [{ find: "a", replace: "b" }], invalid: 0 });
    expect(parseEdits('<think>음</think>{"edits":[{"find":"a","replace":"b"},{"find":1}]}')).toEqual({ edits: [{ find: "a", replace: "b" }], invalid: 1 });
    expect(parseEdits("교체할 것이 없습니다")).toBeNull();
    expect(parseEdits('{"edits":"a"}')).toBeNull();
  });
});

describe("applyEdits", () => {
  it("모든 글자 단위에 적용하고 표의 구조는 그대로 둔다", () => {
    const before = JSON.stringify(draft);
    const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }], []);
    expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe("코딩 캠프 참가 학생은 [확인 필요]까지 신청합니다.");
    expect(getUnitText(out.draft, { in: "body", block: 3, cell: [1, 0] })).toBe("코딩 캠프 간식비");
    expect(out.applied).toEqual([{ id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0", "b3:1:0"] }]);
    expect((out.draft.body[3] as TableBlock).rows.map((r) => r.length)).toEqual([2, 2]);
    expect(JSON.stringify(draft)).toBe(before);
  });

  const cases: [ProposedEdit, DiscardReason][] = [
    [{ find: "[확인 필요]까지", replace: "다음 주까지" }, "protected"],
    [{ find: "해커톤 간식비 | 200,000원", replace: "x" }, "not-found"],
    [{ find: "가. 장소", replace: "나. 장소" }, "format-marker"],
    [{ find: "1부.  끝.", replace: "1부." }, "format-marker"],
    [{ find: "해커톤", replace: "코딩\n캠프" }, "newline"],
    [{ find: "해커톤", replace: "가".repeat(41) }, "too-long"],
    [{ find: "해커톤", replace: "해커톤" }, "no-change"],
    [{ find: "", replace: "x" }, "not-found"],
    [{ find: "해커톤", replace: "" }, "empty-replace"],
  ];
  it.each(cases)("%o은 %s로 버린다", (edit, reason) => {
    const out = applyEdits(draft, [edit], []);
    expect(out.discarded[0].reason).toBe(reason);
    expect(out.applied).toEqual([]);
    expect(out.draft).toEqual(draft);
  });

  it("protectedTexts와 겹치는 find는 버린다", () => {
    const out = applyEdits(winter, [{ find: "AI 해커톤", replace: "코딩 캠프" }], ["겨울 AI 해커톤"]);
    expect(out.discarded[0].reason).toBe("protected");
    expect(out.applied).toEqual([]);
    expect(out.draft).toEqual(winter);
  });

  it("같은 find를 되풀이하면 replace가 달라도 앞의 것만 적용하고 나머지는 duplicate로 버린다", () => {
    const first = { find: "해커톤", replace: "코딩 캠프" };
    const second = { find: "해커톤", replace: "특강" };
    const out = applyEdits(draft, [first, second], []);
    expect(out.applied).toEqual([{ id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0", "b3:1:0"] }]);
    expect(out.discarded).toEqual([{ edit: second, reason: "duplicate" }]);
  });

  it("find가 있는 글자 단위에 replace가 이미 있으면 replace-exists로 버린다", () => {
    const p: Draft = { title: "제목", body: [{ type: "p", text: "코딩 캠프와 해커톤을 함께 합니다" }] };
    const out = applyEdits(p, [{ find: "해커톤", replace: "코딩 캠프" }], []);
    expect(out.discarded[0].reason).toBe("replace-exists");
    expect(out.applied).toEqual([]);
    expect(out.draft).toEqual(p);
  });

  it("앞 교체가 같은 글자 단위에 쓴 replace를 또 쓰면 replace-exists로 버린다", () => {
    const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }, { find: "참가 학생", replace: "코딩 캠프" }], []);
    expect(out.applied).toHaveLength(1);
    expect(out.discarded).toEqual([{ edit: { find: "참가 학생", replace: "코딩 캠프" }, reason: "replace-exists" }]);
  });

  it("'합니다.'의 '다.'처럼 글자 뒤에 붙은 번호 글자는 서식 표지가 아니다", () => {
    const out = applyEdits(draft, [{ find: "신청합니다.", replace: "접수합니다." }], []);
    expect(out.applied).toHaveLength(1);
    expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe("해커톤 참가 학생은 [확인 필요]까지 접수합니다.");
  });

  it("상한을 넘는 교체는 버리고, 앞 교체가 없앤 find는 not-found", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ find: `없음${i}`, replace: "x" }));
    expect(applyEdits(draft, many, []).discarded.filter((d) => d.reason === "over-limit")).toHaveLength(1);
    const chained = applyEdits(draft, [{ find: "해커톤 참가", replace: "캠프 참가" }, { find: "해커톤 참가 학생", replace: "x" }], []);
    expect(chained.discarded).toEqual([{ edit: { find: "해커톤 참가 학생", replace: "x" }, reason: "not-found" }]);
  });
});

describe("revertEdit", () => {
  it("되돌리기는 남아 있는 replace만 되돌린다", () => {
    const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }], []);
    const edited = setUnitText(out.draft, { in: "body", block: 0 }, "캠프 참가 학생은 [확인 필요]까지 신청합니다.");
    expect(liveEdits(edited, out.applied)).toHaveLength(1);
    const back = revertEdit(edited, out.applied[0]);
    expect(getUnitText(back, { in: "body", block: 0 })).toBe("캠프 참가 학생은 [확인 필요]까지 신청합니다.");
    expect(getUnitText(back, { in: "body", block: 3, cell: [1, 0] })).toBe("해커톤 간식비");
    expect(liveEdits(back, out.applied)).toEqual([]);
    expect(revertEdit(back, out.applied[0])).toBe(back);
  });
});

describe("autoReplaceTopic", () => {
  it("실행 조건", () => {
    const base = { fromTemplate: false, hasSubjectField: true, subjectConfirmed: true, request: "코딩 캠프 계획", sourceTitle: "2025학년도 AI 해커톤 운영 계획" };
    const changed = { oldSubject: "AI 해커톤", newSubject: "코딩 캠프", subjectChanged: true } as SubstituteResult;
    expect(autoReplaceTopic({ ...base, result: changed })).toEqual({ oldSubject: "AI 해커톤", newSubject: "코딩 캠프" });
    expect(autoReplaceTopic({ ...base, subjectConfirmed: false, result: changed })).toBeNull();
    expect(autoReplaceTopic({ ...base, result: { ...changed, subjectChanged: false } })).toBeNull();
    expect(autoReplaceTopic({ ...base, fromTemplate: true, result: changed })).toBeNull();
    expect(autoReplaceTopic({ ...base, hasSubjectField: false, result: { ...changed, oldSubject: null, newSubject: null, subjectChanged: false } }))
      .toEqual({ oldSubject: "2025학년도 AI 해커톤 운영 계획", newSubject: "코딩 캠프 계획" });
    expect(autoReplaceTopic({ ...base, hasSubjectField: false, request: "  ", result: changed })).toBeNull();
  });
});

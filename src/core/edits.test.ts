import { describe, it, expect } from "vitest";
import {
  parseEdits,
  applyEdits,
  revertEdit,
  liveEdits,
  autoReplaceTopic,
  type ProposedEdit,
  type DiscardReason,
} from "./edits";
import { getUnitText, setUnitText } from "./units";
import type { Draft, TableBlock } from "./types";
import type { SubstituteResult } from "./substitute";

const draft: Draft = {
  title: "2026학년도 코딩 캠프 운영 계획",
  body: [
    { type: "p", text: "해커톤 참가 학생은 [확인 필요]까지 신청합니다." },
    { type: "p", text: "  가. 장소: AI 융합교실" },
    { type: "p", text: "붙임  운영 계획서 1부.  끝." },
    {
      type: "table",
      rows: [
        [{ text: "항목" }, { text: "금액" }],
        [{ text: "해커톤 간식비" }, { text: "200,000원" }],
      ],
    },
  ],
};
const winter: Draft = {
  ...draft,
  body: [
    { type: "p", text: "겨울 AI 해커톤 참가 학생은 [확인 필요]까지 신청합니다." },
    ...draft.body.slice(1),
  ],
};

describe("parseEdits", () => {
  it("울타리와 생각 단계를 벗기고, 문자열 쌍만 쓴다", () => {
    expect(parseEdits('```json\n{"edits":[{"find":"a","replace":"b"}]}\n```')).toEqual({
      edits: [{ find: "a", replace: "b" }],
      invalid: 0,
    });
    expect(
      parseEdits('<think>음</think>{"edits":[{"find":"a","replace":"b"},{"find":1}]}'),
    ).toEqual({ edits: [{ find: "a", replace: "b" }], invalid: 1 });
    expect(parseEdits("교체할 것이 없습니다")).toBeNull();
    expect(parseEdits('{"edits":"a"}')).toBeNull();
  });
});

describe("applyEdits", () => {
  it("모든 글자 단위에 적용하고 표의 구조는 그대로 둔다", () => {
    const before = JSON.stringify(draft);
    const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }], []);
    expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe(
      "코딩 캠프 참가 학생은 [확인 필요]까지 신청합니다.",
    );
    expect(getUnitText(out.draft, { in: "body", block: 3, cell: [1, 0] })).toBe("코딩 캠프 간식비");
    expect(out.applied).toEqual([
      { id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0", "b3:1:0"] },
    ]);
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
    const out = applyEdits(
      winter,
      [{ find: "AI 해커톤", replace: "코딩 캠프" }],
      ["겨울 AI 해커톤"],
    );
    expect(out.discarded[0].reason).toBe("protected");
    expect(out.applied).toEqual([]);
    expect(out.draft).toEqual(winter);
  });

  it("같은 find를 되풀이하면 replace가 달라도 앞의 것만 적용하고 나머지는 duplicate로 버린다", () => {
    const first = { find: "해커톤", replace: "코딩 캠프" };
    const second = { find: "해커톤", replace: "특강" };
    const out = applyEdits(draft, [first, second], []);
    expect(out.applied).toEqual([
      { id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0", "b3:1:0"] },
    ]);
    expect(out.discarded).toEqual([{ edit: second, reason: "duplicate" }]);
  });

  it("find가 있는 글자 단위에 replace가 이미 있으면 replace-exists로 버린다", () => {
    const p: Draft = {
      title: "제목",
      body: [{ type: "p", text: "코딩 캠프와 해커톤을 함께 합니다" }],
    };
    const out = applyEdits(p, [{ find: "해커톤", replace: "코딩 캠프" }], []);
    expect(out.discarded[0].reason).toBe("replace-exists");
    expect(out.applied).toEqual([]);
    expect(out.draft).toEqual(p);
  });

  it("앞 교체가 같은 글자 단위에 쓴 replace를 또 쓰면 replace-exists로 버린다", () => {
    const out = applyEdits(
      draft,
      [
        { find: "해커톤", replace: "코딩 캠프" },
        { find: "참가 학생", replace: "코딩 캠프" },
      ],
      [],
    );
    expect(out.applied).toHaveLength(1);
    expect(out.discarded).toEqual([
      { edit: { find: "참가 학생", replace: "코딩 캠프" }, reason: "replace-exists" },
    ]);
  });

  it("'합니다.'의 '다.'처럼 글자 뒤에 붙은 번호 글자는 서식 표지가 아니다", () => {
    const out = applyEdits(draft, [{ find: "신청합니다.", replace: "접수합니다." }], []);
    expect(out.applied).toHaveLength(1);
    expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe(
      "해커톤 참가 학생은 [확인 필요]까지 접수합니다.",
    );
  });

  describe("서식 표지는 바꾸지 않는다 (C1)", () => {
    const listed: Draft = {
      title: "제목",
      body: [
        { type: "p", text: "  마. 담당 교사: 김교사" },
        { type: "p", text: "붙임  운영 계획서 1부.  끝." },
      ],
    };
    it.each<ProposedEdit>([
      { find: "마", replace: "바" },
      { find: "1부.  끝", replace: "1부.  마침" },
      { find: "끝", replace: "마침" },
    ])("find가 번호나 '끝.'의 일부와 겹치면 format-marker로 버린다: %o", (edit) => {
      const out = applyEdits(listed, [edit], []);
      expect(out.discarded).toEqual([{ edit, reason: "format-marker" }]);
      expect(out.draft).toEqual(listed);
    });

    it("교체한 결과가 새 서식 표지를 만들면 format-marker로 버린다", () => {
      const done: Draft = { title: "제목", body: [{ type: "p", text: "신청을 완료." }] };
      const out = applyEdits(done, [{ find: "완료", replace: "끝" }], []);
      expect(out.discarded).toEqual([
        { edit: { find: "완료", replace: "끝" }, reason: "format-marker" },
      ]);
      expect(out.draft).toEqual(done);
    });
  });

  describe("미입력 표지와 가림 표지는 새로 만들지 않는다 (C2)", () => {
    it.each<ProposedEdit>([
      { find: "간식비", replace: "[확인 필요]" },
      { find: "간식비", replace: "○○○ 간식비" },
      { find: "간식비", replace: "[전화번호]" },
    ])("replace에 표지가 있으면 protected로 버린다: %o", (edit) => {
      const out = applyEdits(draft, [edit], []);
      expect(out.discarded).toEqual([{ edit, reason: "protected" }]);
      expect(out.draft).toEqual(draft);
    });

    it("교체한 결과가 표지를 새로 만들면 protected로 버린다", () => {
      const p: Draft = { title: "제목", body: [{ type: "p", text: "[확인 기간 필요]" }] };
      const out = applyEdits(p, [{ find: "확인 기간 필요", replace: "확인 필요" }], []);
      expect(out.discarded).toEqual([
        { edit: { find: "확인 기간 필요", replace: "확인 필요" }, reason: "protected" },
      ]);
      expect(out.draft).toEqual(p);
    });

    it("새 주제가 들어간 replace는 쓸 수 있다 (9.4의 예)", () => {
      const out = applyEdits(
        draft,
        [{ find: "해커톤 참가 학생", replace: "특강 참가 학생" }],
        ["특강"],
      );
      expect(out.applied).toHaveLength(1);
      expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe(
        "특강 참가 학생은 [확인 필요]까지 신청합니다.",
      );
    });
  });

  it("앞 교체의 replace를 품거나 그 안에 드는 replace는 replace-exists로 버려 되돌리기가 서로를 망치지 않는다 (I1)", () => {
    const p: Draft = { title: "제목", body: [{ type: "p", text: "해커톤 참가 학생" }] };
    const second = { find: "학생", replace: "캠프팀" };
    const out = applyEdits(p, [{ find: "해커톤", replace: "캠프" }, second], []);
    expect(out.discarded).toEqual([{ edit: second, reason: "replace-exists" }]);
    expect(getUnitText(revertEdit(out.draft, out.applied[0]), { in: "body", block: 0 })).toBe(
      "해커톤 참가 학생",
    );
    const inner = { find: "학생", replace: "캠" };
    const back = applyEdits(
      p,
      [{ find: "해커톤", replace: "캠프" }, { find: "캠프 참가", replace: "행사 참가" }, inner],
      [],
    );
    expect(back.discarded).toEqual([{ edit: inner, reason: "replace-exists" }]);
  });

  describe("숫자는 바꾸지 않는다 (I2)", () => {
    const p: Draft = {
      title: "2025학년도 운영 계획",
      body: [{ type: "p", text: "대상: 희망 학생 30명, 제3회 해커톤" }],
    };
    it.each<ProposedEdit>([
      { find: "30명", replace: "24명" },
      { find: "2025학년도", replace: "2026학년도" },
      { find: "희망 학생 30명", replace: "참가 학생" },
      { find: "희망 학생", replace: "희망 학생 2명" },
    ])("find와 replace의 숫자가 다르면 number-change로 버린다: %o", (edit) => {
      const out = applyEdits(p, [edit], []);
      expect(out.discarded).toEqual([{ edit, reason: "number-change" }]);
      expect(out.draft).toEqual(p);
    });

    it("숫자가 그대로면 적용한다", () => {
      const out = applyEdits(p, [{ find: "제3회 해커톤", replace: "제3회 코딩 캠프" }], []);
      expect(out.applied).toHaveLength(1);
      expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe(
        "대상: 희망 학생 30명, 제3회 코딩 캠프",
      );
    });
  });

  it.each<ProposedEdit>([
    { find: " ", replace: "  " },
    { find: "학", replace: "학교" },
    { find: "!!", replace: "." },
  ])("공백뿐이거나 한 글자이거나 글자와 숫자가 없는 find는 too-short로 버린다 (I3): %o", (edit) => {
    const p: Draft = { title: "제목", body: [{ type: "p", text: "해커톤 참가 학생 신청!!" }] };
    const out = applyEdits(p, [edit], []);
    expect(out.discarded).toEqual([{ edit, reason: "too-short" }]);
    expect(out.draft).toEqual(p);
  });

  describe("양식의 항목 이름은 바꾸지 않는다", () => {
    const form: Draft = {
      title: "2026학년도 해커톤 강사 수당 지급 품의",
      body: [
        { type: "p", text: "  다. 수강 대상: 해커톤 참가 학생" },
        { type: "p", text: "  마. 주요 성과: 학생 57명이 해커톤에 참가하였음." },
        { type: "p", text: "주요 활동: 해커톤 결선" },
        { type: "p", text: "위와 관련하여 지난해 해커톤 운영 결과를 다음과 같이 보고합니다: 요약" },
        {
          type: "table",
          rows: [
            [{ text: "항목" }, { text: "해커톤 예산" }],
            [{ text: "해커톤 간식비" }, { text: "200,000원" }],
          ],
        },
      ],
    };
    it.each<ProposedEdit>([
      { find: "수강 대상", replace: "참가 대상" },
      { find: "주요 성과: 학생 57명이", replace: "참여 학부모 57명이" },
      { find: "성과: 학생", replace: "결과: 학생" },
      { find: "주요 활동", replace: "주요 내용" },
      { find: "해커톤 예산", replace: "코딩 캠프 예산" },
    ])("쌍점 앞의 항목 이름이나 표의 첫 줄과 겹치면 label로 버린다: %o", (edit) => {
      const out = applyEdits(form, [edit], []);
      expect(out.discarded).toEqual([{ edit, reason: "label" }]);
      expect(out.draft).toEqual(form);
    });

    it("항목 이름 뒤의 내용과 표의 둘째 줄부터는 바꾼다", () => {
      const edits = [
        { find: "해커톤 참가 학생", replace: "코딩 캠프 참가 학생" },
        { find: "해커톤에 참가하였음", replace: "코딩 캠프에 참가하였음" },
        { find: "해커톤 결선", replace: "코딩 캠프 발표" },
        { find: "지난해 해커톤 운영", replace: "지난해 코딩 캠프 운영" },
        { find: "해커톤 간식비", replace: "코딩 캠프 간식비" },
      ];
      const out = applyEdits(form, edits, []);
      expect(out.discarded).toEqual([]);
      expect(out.applied).toHaveLength(5);
      expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe(
        "  다. 수강 대상: 코딩 캠프 참가 학생",
      );
      expect(getUnitText(out.draft, { in: "body", block: 4, cell: [0, 1] })).toBe("해커톤 예산");
    });

    it("한 줄짜리 표는 첫 줄도 바꾼다", () => {
      const one: Draft = {
        title: "제목",
        body: [{ type: "table", rows: [[{ text: "해커톤 잔액 반납" }, { text: "27,000원" }]] }],
      };
      const out = applyEdits(one, [{ find: "해커톤 잔액", replace: "캠프 잔액" }], []);
      expect(out.applied).toHaveLength(1);
    });
  });

  it("상한을 넘는 교체는 버리고, 앞 교체가 없앤 find는 not-found", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ find: `없음${i}`, replace: "x" }));
    expect(
      applyEdits(draft, many, []).discarded.filter((d) => d.reason === "over-limit"),
    ).toHaveLength(1);
    const chained = applyEdits(
      draft,
      [
        { find: "해커톤 참가", replace: "캠프 참가" },
        { find: "해커톤 참가 학생", replace: "x" },
      ],
      [],
    );
    expect(chained.discarded).toEqual([
      { edit: { find: "해커톤 참가 학생", replace: "x" }, reason: "not-found" },
    ]);
  });
});

describe("revertEdit", () => {
  it("되돌리기는 남아 있는 replace만 되돌린다", () => {
    const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }], []);
    const edited = setUnitText(
      out.draft,
      { in: "body", block: 0 },
      "캠프 참가 학생은 [확인 필요]까지 신청합니다.",
    );
    expect(liveEdits(edited, out.applied)).toHaveLength(1);
    const back = revertEdit(edited, out.applied[0]);
    expect(getUnitText(back, { in: "body", block: 0 })).toBe(
      "캠프 참가 학생은 [확인 필요]까지 신청합니다.",
    );
    expect(getUnitText(back, { in: "body", block: 3, cell: [1, 0] })).toBe("해커톤 간식비");
    expect(liveEdits(back, out.applied)).toEqual([]);
    expect(revertEdit(back, out.applied[0])).toBe(back);
  });
});

describe("autoReplaceTopic", () => {
  it("실행 조건", () => {
    const base = {
      fromTemplate: false,
      hasSubjectField: true,
      subjectConfirmed: true,
      request: "코딩 캠프 계획",
      sourceTitle: "2025학년도 AI 해커톤 운영 계획",
    };
    const changed = {
      oldSubject: "AI 해커톤",
      newSubject: "코딩 캠프",
      subjectChanged: true,
    } as SubstituteResult;
    expect(autoReplaceTopic({ ...base, result: changed })).toEqual({
      oldSubject: "AI 해커톤",
      newSubject: "코딩 캠프",
    });
    expect(autoReplaceTopic({ ...base, subjectConfirmed: false, result: changed })).toBeNull();
    expect(autoReplaceTopic({ ...base, result: { ...changed, subjectChanged: false } })).toBeNull();
    expect(autoReplaceTopic({ ...base, fromTemplate: true, result: changed })).toBeNull();
    expect(
      autoReplaceTopic({
        ...base,
        hasSubjectField: false,
        result: { ...changed, oldSubject: null, newSubject: null, subjectChanged: false },
      }),
    ).toEqual({ oldSubject: "2025학년도 AI 해커톤 운영 계획", newSubject: "코딩 캠프 계획" });
    expect(
      autoReplaceTopic({ ...base, hasSubjectField: false, request: "  ", result: changed }),
    ).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { buildEditMessages, buildSenGptPrompt } from "./prompt";

const draft = { title: "제목", body: [{ type: "p" as const, text: "본문" }] };

describe("buildSenGptPrompt", () => {
  it("fills in subjects, request and draft when the subject changed", () => {
    const p = buildSenGptPrompt({
      request: "코딩 캠프 운영 계획",
      oldSubject: "AI 해커톤",
      newSubject: "코딩 캠프",
      subjectChanged: true,
      draft,
    });
    expect(p).toBe(
      [
        "당신은 학교 공문(기안문) 작성을 돕는 도우미입니다. 아래 초안을 다음 규칙에 따라 고쳐 주세요.",
        "",
        "규칙",
        "1. 공문의 서식, 항목 번호, 문장 구조, 표의 구조를 그대로 유지합니다.",
        '2. 과거 주제("AI 해커톤")와 관련된 표현이 남아 있으면 새 주제("코딩 캠프")에 맞게 고칩니다. 그 밖의 내용은 바꾸지 않습니다.',
        '3. "[확인 필요]"와 "○○○", "[전화번호]"처럼 가려진 표지는 그대로 둡니다.',
        "4. 초안에 없는 내용을 새로 추가하지 않습니다.",
        "5. 고친 초안 전체만 출력합니다.",
        "",
        "작성하려는 기안: 코딩 캠프 운영 계획",
        "",
        "초안",
        "제목: 제목",
        "",
        "본문",
      ].join("\n"),
    );
  });
  it("uses the alternative rule 2 when the subject did not change", () => {
    const p = buildSenGptPrompt({
      request: "r",
      oldSubject: null,
      newSubject: null,
      subjectChanged: false,
      draft: { title: "t", body: [] },
    });
    expect(p).toContain(
      "2. 어색한 표현이 있으면 문장 구조를 유지한 채로 다듬습니다. 그 밖의 내용은 바꾸지 않습니다.",
    );
    expect(p).not.toContain("과거 주제");
  });
});

describe("buildEditMessages", () => {
  it("표는 줄마다 칸을 ' | '로 잇고, 지시와 주제를 담는다", () => {
    const m = buildEditMessages({
      request: "코딩 캠프 운영 계획",
      oldSubject: "AI 해커톤",
      newSubject: "코딩 캠프",
      draft: {
        title: "코딩 캠프 운영 계획",
        body: [
          { type: "p", text: "해커톤 참가 학생" },
          {
            type: "table",
            rows: [
              [{ text: "항목" }, { text: "금액" }],
              [{ text: "간식비" }, { text: "200,000원" }],
            ],
          },
        ],
      },
    });
    expect(m.user).toContain("과거 주제: AI 해커톤\n새 주제: 코딩 캠프");
    expect(m.user).toContain(
      "제목: 코딩 캠프 운영 계획\n해커톤 참가 학생\n항목 | 금액\n간식비 | 200,000원",
    );
    expect(m.system).toContain('{"edits":[{"find":');
    expect(m.system).toContain("[확인 필요]");
    expect(m.system).toContain('{"edits":[]}');
  });
});

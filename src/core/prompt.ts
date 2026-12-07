import { bodyToMarkdown } from "./clipboardFormat";
import type { Draft } from "./types";

export interface ChatMessages {
  system: string;
  user: string;
}

export function buildSenGptPrompt(a: {
  request: string;
  oldSubject: string | null;
  newSubject: string | null;
  subjectChanged: boolean;
  draft: Draft;
}): string {
  const rule2 = a.subjectChanged
    ? `2. 과거 주제("${a.oldSubject ?? ""}")와 관련된 표현이 남아 있으면 새 주제("${a.newSubject ?? ""}")에 맞게 고칩니다. 그 밖의 내용은 바꾸지 않습니다.`
    : "2. 어색한 표현이 있으면 문장 구조를 유지한 채로 다듬습니다. 그 밖의 내용은 바꾸지 않습니다.";
  return [
    "당신은 학교 공문(기안문) 작성을 돕는 도우미입니다. 아래 초안을 다음 규칙에 따라 고쳐 주세요.",
    "",
    "규칙",
    "1. 공문의 서식, 항목 번호, 문장 구조, 표의 구조를 그대로 유지합니다.",
    rule2,
    '3. "[확인 필요]"와 "○○○", "[전화번호]"처럼 가려진 표지는 그대로 둡니다.',
    "4. 초안에 없는 내용을 새로 추가하지 않습니다.",
    "5. 고친 초안 전체만 출력합니다.",
    "",
    `작성하려는 기안: ${a.request}`,
    "",
    "초안",
    `제목: ${a.draft.title}`,
    "",
    bodyToMarkdown(a.draft.body),
  ].join("\n");
}

const EDIT_SYSTEM = [
  "당신은 학교 공문(기안문) 작성을 돕는 도우미입니다. 초안에서 과거 주제와 관련되어 남은 표현만 찾아 새 주제에 맞게 바꿉니다.",
  "",
  "규칙",
  "1. 문장을 새로 쓰거나 문장 구조, 표의 구조를 바꾸지 않습니다. 남은 표현만 바꿉니다.",
  '2. "find"는 초안에 글자 그대로 있는 짧은 표현이어야 하고, 한 줄을 넘지 않습니다.',
  '3. 항목 번호("1.", "가.", "(1)" 등)와 "끝."은 건드리지 않습니다.',
  '4. "[확인 필요]", "○○○", "[전화번호]" 같은 표지와 날짜, 금액, 인원은 건드리지 않습니다.',
  '5. 바꿀 것이 없으면 {"edits":[]}만 출력합니다.',
  "",
  '출력 형식: JSON만 출력합니다. {"edits":[{"find":"초안의 표현","replace":"바꿀 표현"}]}',
].join("\n");

export function buildEditMessages(a: {
  request: string;
  oldSubject: string;
  newSubject: string;
  draft: Draft;
}): ChatMessages {
  const body = a.draft.body.map((block) =>
    block.type === "p"
      ? block.text
      : block.rows.map((row) => row.map((cell) => cell.text).join(" | ")).join("\n"),
  );
  const user = [
    `작성하려는 기안: ${a.request}`,
    `과거 주제: ${a.oldSubject}`,
    `새 주제: ${a.newSubject}`,
    "",
    "초안",
    `제목: ${a.draft.title}`,
    ...body,
  ].join("\n");
  return { system: EDIT_SYSTEM, user };
}

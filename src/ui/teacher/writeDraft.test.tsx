// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SENGPT_URL } from "../../config";
import { parseDataFile } from "../../core/dataFile";
import type { EmbedderClient } from "../../ml/embedderClient";
import { appendUsage } from "../../storage/teacherDb";
import sampleFile from "../../../fixtures/dist/gian-sample-2026-11.json";
import type { AppData } from "./useDataFile";
import { WriteScreen } from "./WriteScreen";

vi.mock("../../storage/teacherDb", () => ({ appendUsage: vi.fn(() => Promise.resolve()) }));

const parsed = parseDataFile(sampleFile);
if (!parsed.ok) throw new Error("fixture must parse");
const file = parsed.data;
const sample: AppData = {
  loaded: {
    meta: {
      dataVersion: file.dataVersion,
      school: file.school,
      createdAt: file.createdAt,
      embedding: file.embedding,
      docCount: file.documents.length,
      loadedAt: "2026-11-25T00:00:00.000Z",
    },
    docTypes: file.docTypes,
    documents: file.documents,
  },
  vectorsUsable: false,
};

const failedState = { status: "failed", loaded: 0, total: 0 } as const;
const failedEmbedder: EmbedderClient = {
  getState: () => failedState,
  subscribe: () => () => undefined,
  load: () => undefined,
  embedQuery: () => Promise.reject(new Error("embedder-not-ready")),
  embedPassages: () => Promise.reject(new Error("embedder-not-ready")),
};

class FakeClipboardItem {
  types: string[];
  constructor(public data: Record<string, Blob>) {
    this.types = Object.keys(data);
  }
}
const clipboardWrite = vi.fn((_items: FakeClipboardItem[]) => Promise.resolve());
const clipboardWriteText = vi.fn((_text: string) => Promise.resolve());

const user = userEvent.setup();
const renderWrite = () =>
  render(
    <WriteScreen data={sample} embedder={failedEmbedder} now={() => new Date(2026, 10, 25)} />,
  );
const card = (title: string) => screen.getByText(title).closest("section") as HTMLElement;
const changeCard = () => card("이번에 바뀌는 내용");
const draftCard = () => card("초안");
const usage = () => vi.mocked(appendUsage).mock.calls.map((c) => c[0]);

async function searchAndSelectHackathon() {
  renderWrite();
  const box = screen.getByRole("textbox", { name: "검색어" });
  await user.type(box, "AI 해커톤 운영 계획{Enter}");
  await screen.findAllByTestId("result-item");
}
const fill = (label: string, value: string) =>
  user.type(within(changeCard()).getByRole("textbox", { name: label }), value);
const makeDraft = () => user.click(screen.getByRole("button", { name: "초안 만들기" }));
const summary = (m: number, l: number) => `미입력 ${m}곳 · 과거 값 ${l}곳`;

async function draftWithTwoFields() {
  await searchAndSelectHackathon();
  await fill("일시", "2026. 12. 11.(금) 13:00~17:00");
  await fill("대상", "1~2학년 희망 학생 48명");
  await makeDraft();
}

beforeEach(() => {
  vi.mocked(appendUsage).mockClear();
  clipboardWrite.mockClear();
  clipboardWriteText.mockClear();
  clipboardWrite.mockImplementation(() => Promise.resolve());
  vi.stubGlobal("ClipboardItem", FakeClipboardItem);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { write: clipboardWrite, writeText: clipboardWriteText },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("초안 카드는 [초안 만들기]를 누르기 전에는 없다", async () => {
  await searchAndSelectHackathon();
  expect(screen.queryByText("치환 초안")).not.toBeInTheDocument();
});

test("초안 만들기: 표지, 요약, 치환된 본문, 미입력 강조", async () => {
  await draftWithTwoFields();
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  // 과거 값 3곳: 확정하지 않은 행사명 2곳, 대상이 바뀌었는데 표에 남은 "40명" 1곳
  expect(within(draftCard()).getByText(summary(3, 3))).toBeInTheDocument();
  expect(
    within(draftCard()).getByText(/가\. 일시: 2026\. 12\. 11\.\(금\) 13:00~17:00/),
  ).toBeInTheDocument();
  expect(within(draftCard()).getAllByTestId("highlight-missing")).toHaveLength(3);
  expect(within(draftCard()).getAllByTestId("highlight-leftover")).toHaveLength(3);
  expect(within(draftCard()).getByText("제목")).toBeInTheDocument();
  expect(usage()).toContainEqual(
    expect.objectContaining({
      type: "draft",
      docId: "d-0001",
      typeId: "event-plan",
      missing: 3,
      leftover: 3,
      autoApplied: 0,
      autoDiscarded: 0,
    }),
  );

  await user.click(screen.getByRole("button", { name: "그대로 사용" }));
  await makeDraft();
  expect(within(draftCard()).getByText(summary(3, 1))).toBeInTheDocument();
});

test("대상이 바뀌면 표에 남은 과거 인원을 표시하고, 표 위에 확인 알림을 띄운다", async () => {
  await draftWithTwoFields();
  const table = within(draftCard()).getByRole("table");
  const left = within(table).getAllByTestId("highlight-leftover");
  expect(left.map((el) => el.textContent)).toEqual(["40명"]);
  expect(
    within(draftCard())
      .getAllByRole("note")
      .map((el) => el.textContent),
  ).toEqual(["표의 금액과 수량이 바뀐 내용과 맞는지 확인해 주세요"]);
  expect(within(table).queryByText(/확인해 주세요/)).not.toBeInTheDocument();
});

test("대상과 예산이 그대로면 표 알림을 띄우지 않는다", async () => {
  await searchAndSelectHackathon();
  await fill("대상", "1~2학년 희망 학생 40명");
  await fill("소요 예산", "1,200,000원");
  await makeDraft();
  expect(within(draftCard()).queryByRole("note")).not.toBeInTheDocument();
});

test("문단을 눌러 고치면 미입력이 줄고, 포커스를 잃을 때 반영된다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "그대로 사용" }));
  await makeDraft();
  await user.click(within(draftCard()).getByRole("button", { name: /라\. 소요 예산/ }));
  const area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  expect(area).toHaveValue("  라. 소요 예산: [확인 필요]");
  await user.clear(area);
  await user.type(area, "  라. 소요 예산: 1,500,000원");
  expect(within(draftCard()).getByText(summary(3, 1))).toBeInTheDocument(); // 아직 반영 전, 과거 값은 표의 "40명"
  await user.tab();
  expect(
    within(draftCard()).queryByRole("textbox", { name: "초안 문단 편집" }),
  ).not.toBeInTheDocument();
  expect(within(draftCard()).getByText(/라\. 소요 예산: 1,500,000원/)).toBeInTheDocument();
  expect(within(draftCard()).getByText(summary(2, 1))).toBeInTheDocument();
});

test("Esc는 편집을 취소하고, 줄바꿈은 문단을 나누며, 빈 값은 문단을 지운다", async () => {
  await draftWithTwoFields();
  await user.click(within(draftCard()).getByRole("button", { name: /다\. 장소/ }));
  let area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  await user.type(area, "XYZ{Escape}");
  expect(
    within(draftCard()).queryByRole("textbox", { name: "초안 문단 편집" }),
  ).not.toBeInTheDocument();
  expect(within(draftCard()).queryByText(/XYZ/)).not.toBeInTheDocument();

  await user.click(within(draftCard()).getByRole("button", { name: /다\. 장소/ }));
  area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  await user.clear(area);
  await user.type(area, "첫째{Enter}둘째");
  await user.tab();
  expect(within(draftCard()).getByRole("button", { name: "첫째" })).toBeInTheDocument();
  expect(within(draftCard()).getByRole("button", { name: "둘째" })).toBeInTheDocument();

  await user.click(within(draftCard()).getByRole("button", { name: "둘째" }));
  await user.clear(within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" }));
  await user.tab();
  expect(within(draftCard()).queryByRole("button", { name: "둘째" })).not.toBeInTheDocument();
});

test("제목과 표 칸을 고칠 수 있다", async () => {
  await draftWithTwoFields();
  await user.click(
    within(draftCard()).getByRole("button", { name: /^2026학년도 2학기\s*AI 해커톤\s*운영 계획$/ }),
  );
  const title = within(draftCard()).getByRole("textbox", { name: "초안 제목 편집" });
  await user.clear(title);
  await user.type(title, "새 제목");
  await user.tab();
  expect(within(draftCard()).getByRole("button", { name: "새 제목" })).toBeInTheDocument();

  await user.click(within(draftCard()).getByRole("button", { name: "간식비" }));
  const cell = within(draftCard()).getByRole("textbox", { name: "초안 칸 편집" });
  await user.clear(cell);
  await user.type(cell, "다과비");
  await user.tab();
  expect(within(draftCard()).getByRole("button", { name: "다과비" })).toBeInTheDocument();
});

test("표 줄 삭제와 줄 추가", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "그대로 사용" }));
  await makeDraft();
  const rows = () => within(draftCard()).getAllByRole("row").length;
  expect(rows()).toBe(4);
  expect(within(draftCard()).getByText(summary(3, 1))).toBeInTheDocument();

  await user.click(within(draftCard()).getByRole("button", { name: "4번째 줄 삭제" }));
  expect(rows()).toBe(3);
  expect(within(draftCard()).getByText(summary(2, 1))).toBeInTheDocument();

  await user.click(within(draftCard()).getByRole("button", { name: "2번째 줄 추가" }));
  expect(rows()).toBe(4);
});

test("본문 복사: text/html과 text/plain을 함께 쓰고 남은 항목을 알린다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "그대로 사용" }));
  await makeDraft();
  await user.click(within(draftCard()).getByRole("button", { name: /라\. 소요 예산/ }));
  const area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  await user.clear(area);
  await user.type(area, "  라. 소요 예산: 1,500,000원");
  await user.tab();
  await user.click(within(draftCard()).getByRole("button", { name: "4번째 줄 삭제" }));

  await user.click(screen.getByRole("button", { name: "본문 복사" }));
  const item = clipboardWrite.mock.calls[0][0][0];
  expect(item.types).toEqual(expect.arrayContaining(["text/html", "text/plain"]));
  const html = await item.data["text/html"].text();
  const plain = await item.data["text/plain"].text();
  expect(html).toContain("<table");
  expect(html).not.toContain("새 제목");
  expect(plain).toContain("간식비\t5,000원 × 40명\t200,000원");
  expect(plain).not.toContain("2026학년도 2학기 AI 해커톤 운영 계획\n");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "확인이 필요한 부분이 2곳 남아 있습니다",
  );
  expect(appendUsage).toHaveBeenCalledWith(
    expect.objectContaining({ type: "copy", kind: "body", missing: 1, leftover: 1 }),
  );
  const copy = usage().find((u) => u.type === "copy");
  expect(copy && "elapsedMs" in copy && typeof copy.elapsedMs).toBe("number");
});

test("남은 항목이 없으면 '본문을 복사했습니다'", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "그대로 사용" }));
  await makeDraft();
  for (const name of [/라\. 소요 예산/, /마\. 담당 교사/]) {
    await user.click(within(draftCard()).getByRole("button", { name }));
    await user.clear(within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" }));
    await user.tab();
  }
  await user.click(within(draftCard()).getByRole("button", { name: "4번째 줄 삭제" }));
  await user.click(within(draftCard()).getByRole("button", { name: /5,000원 ×\s*40명/ }));
  const cell = within(draftCard()).getByRole("textbox", { name: "초안 칸 편집" });
  await user.clear(cell);
  await user.type(cell, "5,000원 × 48명");
  await user.tab();
  expect(within(draftCard()).getByText(summary(0, 0))).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "본문 복사" }));
  expect(await screen.findByRole("status")).toHaveTextContent("본문을 복사했습니다");
});

test("프롬프트 복사: 요청 문장이 들어가고 안내가 표시된다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "senGPT용 프롬프트 복사" }));
  expect(clipboardWriteText).toHaveBeenCalledTimes(1);
  expect(clipboardWriteText.mock.calls[0][0]).toContain("작성하려는 기안: AI 해커톤 운영 계획");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "프롬프트를 복사했습니다. senGPT에 붙여 넣어 주세요.",
  );
  expect(appendUsage).toHaveBeenCalledWith(
    expect.objectContaining({ type: "copy", kind: "prompt" }),
  );
});

test("클립보드 쓰기가 거절되면 안내하고 기록하지 않는다", async () => {
  await draftWithTwoFields();
  clipboardWrite.mockImplementation(() => Promise.reject(new Error("denied")));
  await user.click(screen.getByRole("button", { name: "본문 복사" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "복사하지 못했습니다. 초안을 직접 선택하여 복사해 주세요.",
  );
  expect(usage().some((u) => u.type === "copy")).toBe(false);
});

test("클립보드 API가 없어도 안내한다", async () => {
  await draftWithTwoFields();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  await user.click(screen.getByRole("button", { name: "senGPT용 프롬프트 복사" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "복사하지 못했습니다. 초안을 직접 선택하여 복사해 주세요.",
  );
});

test("평가는 한 번만 기록하고, 사용 기록에는 요청과 초안이 들어가지 않는다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "도움이 됨" }));
  expect(appendUsage).toHaveBeenCalledWith({
    type: "feedback",
    at: expect.any(String),
    docId: "d-0001",
    helpful: true,
  });
  expect(within(draftCard()).getByText("의견을 기록했습니다")).toBeInTheDocument();
  expect(within(draftCard()).queryByRole("button", { name: "아쉬움" })).not.toBeInTheDocument();
  expect(usage().filter((u) => u.type === "feedback")).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "본문 복사" }));
  await screen.findByRole("status");
  expect(JSON.stringify(usage())).not.toContain("해커톤");
});

test("새 검색을 하면 이전 초안과 안내가 사라진다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "본문 복사" }));
  await screen.findByRole("status");
  const box = screen.getByRole("textbox", { name: "검색어" });
  await user.clear(box);
  await user.type(box, "AI 해커톤 운영 계획{Enter}");
  await screen.findAllByTestId("result-item");
  expect(screen.queryByText("치환 초안")).not.toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("프롬프트를 복사하면 SENGPT_URL로 가는 [senGPT 열기]를 새 탭 링크로 표시한다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "senGPT용 프롬프트 복사" }));
  await screen.findByRole("status");
  expect(SENGPT_URL).toMatch(/^https:\/\//);
  const link = screen.getByRole("link", { name: "senGPT 열기" });
  expect(link).toHaveAttribute("href", SENGPT_URL);
  expect(link).toHaveAttribute("target", "_blank");
});

test("기본 서식의 행사명은 비어 있고 과거 값으로 취급하지 않는다", async () => {
  renderWrite();
  await user.type(screen.getByRole("textbox", { name: "검색어" }), "급식실 방역 소독{Enter}");
  await screen.findByText("유사한 기안을 찾지 못했습니다");
  await user.click(screen.getByRole("button", { name: "운영 계획" }));
  const subject = within(changeCard()).getByRole("textbox", { name: "행사명" });
  expect(subject).toHaveValue("");
  expect(subject).toHaveAttribute("placeholder", "비워 두면 [확인 필요]로 표시됩니다");
  expect(within(changeCard()).queryByText("과거 기안과 같음")).not.toBeInTheDocument();
  expect(
    within(changeCard()).queryByRole("button", { name: "그대로 사용" }),
  ).not.toBeInTheDocument();
  await makeDraft();
  expect(
    within(draftCard()).getByRole("button", { name: /^2026학년도\s*\[확인 필요\]\s*운영 계획$/ }),
  ).toBeInTheDocument();
  expect(within(draftCard()).queryByText(/○○ 행사/)).not.toBeInTheDocument();
});

test("초안을 고치면 이전 복사 안내가 사라진다", async () => {
  await draftWithTwoFields();
  await user.click(screen.getByRole("button", { name: "본문 복사" }));
  expect(await screen.findByRole("status")).toHaveTextContent("확인이 필요한 부분이");
  await user.click(within(draftCard()).getByRole("button", { name: /라\. 소요 예산/ }));
  const area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  await user.clear(area);
  await user.type(area, "  라. 소요 예산: 1,500,000원");
  await user.tab();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("'치환 초안' 표지는 중립 색조를 쓴다 (성공 색조는 자동 생성 표지용)", async () => {
  await draftWithTwoFields();
  const tag = within(draftCard()).getByText("치환 초안");
  expect(tag.className).toMatch(/neutral/);
  expect(tag.className).not.toMatch(/success/);
});

test("초안의 표에는 문서의 칸만 있고, 줄 도구는 표 밖에서 이름과 키보드로 쓸 수 있다", async () => {
  await draftWithTwoFields();
  const table = within(draftCard()).getByRole("table");
  expect(table.querySelectorAll("button")).toHaveLength(0);
  const source = sample.loaded.documents
    .find((d) => d.id === "d-0001")!
    .body!.find((b) => b.type === "table")!;
  if (source.type !== "table") throw new Error("table expected");
  expect(Array.from(table.querySelectorAll("tr"), (tr) => tr.children.length)).toEqual(
    source.rows.map((r) => r.length),
  );
  const del = within(draftCard()).getByRole("button", { name: "4번째 줄 삭제" });
  expect(table.contains(del)).toBe(false);
  del.focus();
  await user.keyboard("{Enter}");
  expect(within(draftCard()).getAllByRole("row")).toHaveLength(3);
});

test("한글 조합 중의 Esc는 편집을 취소하지 않는다", async () => {
  await draftWithTwoFields();
  await user.click(within(draftCard()).getByRole("button", { name: /다\. 장소/ }));
  const area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  await user.type(area, " 2층");
  fireEvent.keyDown(area, { key: "Escape", isComposing: true });
  expect(within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" })).toBe(area);
  await user.tab();
  expect(within(draftCard()).getByText(/다\. 장소: .* 2층/)).toBeInTheDocument();
});

test("제목에서 Enter는 줄을 바꾸지 않고 편집을 마친다 (조합 중 Enter는 제외)", async () => {
  await draftWithTwoFields();
  await user.click(
    within(draftCard()).getByRole("button", { name: /^2026학년도 2학기\s*AI 해커톤\s*운영 계획$/ }),
  );
  const title = within(draftCard()).getByRole("textbox", { name: "초안 제목 편집" });
  await user.clear(title);
  await user.type(title, "새 제목");
  fireEvent.keyDown(title, { key: "Enter", isComposing: true });
  expect(within(draftCard()).getByRole("textbox", { name: "초안 제목 편집" })).toBe(title);
  await user.type(title, "{Enter}");
  expect(
    within(draftCard()).queryByRole("textbox", { name: "초안 제목 편집" }),
  ).not.toBeInTheDocument();
  expect(within(draftCard()).getByRole("button", { name: "새 제목" })).toBeInTheDocument();
});

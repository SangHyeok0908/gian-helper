// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../App";
import { encodeVector, parseDataFile } from "../../core/dataFile";
import { schoolYearOf } from "../../core/schoolYear";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import { sourcePath } from "../../../fixtures/admin/sources";

// App does not take a download function; the admin screen's real one is swapped for a mock so the test gets the text.
const download = vi.hoisted(() => vi.fn<(filename: string, text: string) => void>());
vi.mock("./download", () => ({ downloadText: download }));

type User = ReturnType<typeof userEvent.setup>;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const registerCsv = () => new File([readFileSync(join(ROOT, "fixtures/admin/register-2026-11.csv"))], "register-2026-11.csv", { type: "text/csv" });
function bodyFile(docNumber: string): File {
  const path = sourcePath(docNumber);
  return new File([readFileSync(path)], basename(path));
}

const unitVector = () => new Float32Array(384).fill(1 / Math.sqrt(384));

/** Starts idle and becomes ready on `load`; `fail` stands for a PC that cannot download the model. */
function fakeEmbedder() {
  let state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  const listeners = new Set<(s: EmbedderState) => void>();
  const set = (s: EmbedderState) => {
    state = s;
    listeners.forEach((fn) => fn(state));
  };
  const embedder = {
    getState: () => state,
    subscribe: (fn: (s: EmbedderState) => void) => {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    load: vi.fn(() => set({ status: "ready", loaded: 100, total: 100 })),
    embedQuery: vi.fn(() => Promise.reject(new Error("embedder-not-ready"))),
    embedPassages: vi.fn(async (docs: unknown[], onProgress?: (done: number, total: number) => void) => {
      onProgress?.(docs.length, docs.length);
      return docs.map(() => unitVector());
    }),
  } satisfies EmbedderClient;
  return { embedder, fail: () => act(() => set({ status: "failed", loaded: 0, total: 0 })) };
}

const N01 = "가상고등학교-10001";
const N15 = "가상고등학교-10015";
const N27 = "가상고등학교-10027";
const T01 = "2025학년도 2학기 AI 해커톤 운영 계획";
const T15 = "2024학년도 진로 특강 외부 강사 수당 지급 품의";
const T27 = "2024학년도 진로 특강 운영 결과 보고";
const T1270 = "2024학년도 체육 대회 운영 계획";

const nav = () => within(screen.getByRole("navigation"));
const goto = (user: User, name: string) => user.click(nav().getByRole("link", { name }));
const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);
const unitElement = (key: string) => document.querySelector(`[data-unit="${key}"]`) as HTMLElement;

/** Selects the first occurrence of `text` under `el`, walking its text nodes in order. */
function selectText(el: HTMLElement, text: string) {
  const nodes: Text[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) nodes.push(walk.currentNode as Text);
  const at = nodes.map((n) => n.data).join("").indexOf(text);
  if (at < 0) throw new Error(`text not found: ${text}`);
  const point = (offset: number): [Text, number] => {
    let rest = offset;
    for (const n of nodes) {
      if (rest <= n.data.length) return [n, rest];
      rest -= n.data.length;
    }
    throw new Error("offset out of range");
  };
  const range = document.createRange();
  range.setStart(...point(at));
  range.setEnd(...point(at + text.length));
  const sel = document.getSelection() as Selection;
  sel.removeAllRanges();
  sel.addRange(range);
  act(() => { document.dispatchEvent(new Event("selectionchange")); });
}

/** Opens a row of the register table from the list screen. */
async function openRow(user: User, title: string) {
  await goto(user, "목록");
  await user.click(await screen.findByRole("button", { name: title }));
  await screen.findByRole("heading", { name: title, level: 2 });
}

async function finishReview(user: User, typeName: string) {
  await user.selectOptions(screen.getByLabelText("기안 유형"), typeName);
  await user.click(screen.getByRole("button", { name: "검수 완료" }));
  expect(await screen.findByText("검수를 마쳤습니다.")).toBeInTheDocument();
  expect(screen.getByTestId("doc-status")).toHaveTextContent("검수 완료");
}

/** Handles every candidate, marks `subject` in the title as the 주제 field with its other places, and finishes the review. */
async function reviewWithBody(user: User, title: string, subject: string, typeName: string) {
  await openRow(user, title);
  await waitFor(() => expect(document.querySelectorAll("p[data-unit]").length).toBeGreaterThan(0));
  const pii = section("후보").getByRole("button", { name: "개인정보 후보 모두 가리기" });
  if (!pii.hasAttribute("disabled")) await user.click(pii);
  expect(screen.getByText("개인정보 후보 0건")).toBeInTheDocument();
  const fields = section("후보").getByRole("button", { name: "강조 항목 후보 모두 확정" });
  if (!fields.hasAttribute("disabled")) await user.click(fields);
  expect(screen.getByText("강조 항목 후보 0건")).toBeInTheDocument();

  selectText(unitElement("title"), subject);
  expect(screen.getByText(`선택한 글자: 「${subject}」`)).toBeInTheDocument();
  await user.type(screen.getByLabelText("항목 이름"), "행사명");
  await user.selectOptions(screen.getByLabelText("항목 종류"), "주제");
  await user.click(screen.getByRole("button", { name: "강조 항목으로 지정" }));
  expect(screen.getByText(/^같은 표현이 \d+곳 더 있습니다\.$/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "모두 추가" }));
  expect(screen.queryByText(/같은 표현이/)).not.toBeInTheDocument();
  expect(unitElement("title").querySelector('[title="행사명"]')).toHaveTextContent(subject);

  await finishReview(user, typeName);
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  window.location.hash = "#/admin";
  download.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("변환·검수 화면에서 만든 데이터 파일을 선생님용 화면에서 불러와 검색하고 초안을 만듦", async () => {
  const fake = fakeEmbedder();
  const user = userEvent.setup();
  render(<App embedder={fake.embedder} />);

  // 1. 목록을 불러오고 작업 설정을 저장한다
  await screen.findByRole("button", { name: "문서등록대장 CSV 불러오기" });
  await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), registerCsv());
  await screen.findByText("기안 47건을 목록에 추가했습니다.");
  await goto(user, "작업 설정");
  const info = section("데이터 파일 정보");
  expect(info.getByLabelText("학교 이름")).toHaveValue("가상고등학교"); // 목록의 문서번호에서 채워졌다
  await user.type(info.getByLabelText("데이터 버전"), "2026-11");
  await user.click(info.getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  const names = section("이름 목록");
  await user.type(names.getByLabelText("이름 목록"), "김가상");
  await user.click(names.getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");

  // 2. 기안 유형 세 가지를 만든다
  await goto(user, "기본 서식");
  for (const name of ["운영 계획", "강사 수당 지급 품의", "결과 보고"]) {
    await user.type(await screen.findByLabelText("유형 이름"), name);
    await user.click(screen.getByRole("button", { name: "유형 추가" }));
    await screen.findByText("유형을 추가했습니다.");
  }
  expect(screen.getAllByRole("link", { name: "편집" })).toHaveLength(3);

  // 3. 본문 파일 셋을 한꺼번에 넣고, 기안마다 검수를 마친다
  await goto(user, "목록");
  await user.upload(await screen.findByLabelText("본문 파일 불러오기 입력"), [N01, N15, N27].map(bodyFile));
  expect(await screen.findByText("본문 3건을 넣었습니다.")).toBeInTheDocument();
  expect(screen.getByText("목록 47건 · 선택 36건 · 본문 입력 3건 · 검수 완료 0건")).toBeInTheDocument();

  await reviewWithBody(user, T01, "AI 해커톤", "운영 계획");
  await reviewWithBody(user, T15, "진로 특강", "강사 수당 지급 품의");
  // 원문의 전화번호는 가려졌다
  expect(document.querySelector('[title="가림: [전화번호]"]')).toHaveTextContent("010-1234-5678");
  await reviewWithBody(user, T27, "진로 특강", "결과 보고");

  await openRow(user, T1270);
  expect(screen.getByText("본문이 없습니다. 목록만 있는 기안으로 내보냅니다.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "본문 없이 목록만" }));
  await finishReview(user, "운영 계획");

  await goto(user, "목록");
  expect(await screen.findByText("목록 47건 · 선택 36건 · 본문 입력 3건 · 검수 완료 4건")).toBeInTheDocument();

  // 운영 계획의 서식을 검수한 해커톤 기안에서 가져온다
  await goto(user, "기본 서식");
  await user.click((await screen.findAllByRole("link", { name: "편집" }))[0]);
  await user.selectOptions(await screen.findByLabelText("검수한 기안에서 가져오기"), T01);
  await user.click(screen.getByRole("button", { name: "가져오기" }));
  expect(unitElement("title")).toHaveTextContent("0000학년도 2학기 ○○ 행사 운영 계획");
  await user.click(screen.getByRole("button", { name: "저장" }));
  expect(await screen.findByText("서식을 저장했습니다.")).toBeInTheDocument();

  // 4. 내보내고, 받은 파일을 검증한다
  await goto(user, "내보내기");
  expect(await screen.findByText("내보낼 기안 4건")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "데이터 파일 내보내기" }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(fake.embedder.load).toHaveBeenCalledTimes(1);
  const [filename, text] = download.mock.calls[0];
  expect(filename).toBe("gian-data-2026-11.json");
  const parsed = parseDataFile(JSON.parse(text));
  if (!parsed.ok) throw new Error(`exported file must parse: ${JSON.stringify(parsed)}`);
  const file = parsed.data;
  expect([file.school, file.dataVersion]).toEqual(["가상고등학교", "2026-11"]);
  expect(file.docTypes.map((t) => t.name)).toEqual(["운영 계획", "강사 수당 지급 품의", "결과 보고"]);
  expect(file.docTypes[0].template.title).toBe("0000학년도 2학기 ○○ 행사 운영 계획");
  expect(file.documents.map((d) => d.title).sort()).toEqual([T01, T15, T27, T1270].sort());
  expect(file.documents.find((d) => d.title === T1270)?.body).toBeNull();
  expect(file.documents.every((d) => d.vector === encodeVector(unitVector()))).toBe(true);
  expect(text).not.toContain("010-1234-5678");
  expect(text).not.toContain("김가상"); // 이름 목록의 이름은 가려졌다
  expect(text).not.toContain("박가상"); // 결재란(본문 책갈피 밖)은 읽지 않는다
  expect(text).not.toContain("이가상"); // 목록의 기안자 이름은 내보내지 않는다
  expect(await screen.findByText(/데이터 파일을 내려받았습니다\./)).toBeInTheDocument();

  // 5. 선생님용 화면에서 그 파일을 불러온다. 이 PC는 검색 모델을 받지 못해 키워드 검색을 쓴다.
  fake.fail();
  await act(async () => { window.location.hash = "#/"; });
  await user.upload(await screen.findByLabelText("데이터 파일 선택 입력"), new File([text], filename, { type: "application/json" }));
  expect(await screen.findByText("2026년 11월 버전 · 기안 4건")).toBeInTheDocument();

  const box = screen.getByRole("textbox", { name: "검색어" });
  await user.type(box, "진로 특강 강사 수당{Enter}");
  const items = await screen.findAllByTestId("result-item");
  expect(screen.getByText("키워드 검색 사용 중")).toBeInTheDocument();
  const hit = items.find((el) => el.textContent?.includes(T15));
  expect(hit).toBeDefined();
  await user.click(hit!);
  expect(hit).toHaveAttribute("aria-selected", "true");
  const source = within(screen.getByText("선택한 기안 원문").closest("section") as HTMLElement);
  expect(source.getAllByText(/○○○/).length).toBeGreaterThan(0);
  expect(source.getAllByText(/\[전화번호\]/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/010-1234-5678/)).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "초안 만들기" }));
  const draft = within(screen.getByText("치환 초안").closest("section") as HTMLElement);
  const year = schoolYearOf(new Date());
  expect(draft.getByRole("button", { name: new RegExp(`^${year}학년도\\s*진로 특강\\s*외부 강사 수당 지급 품의$`) })).toBeInTheDocument();
});

// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const user = userEvent.setup();
const renderWrite = () =>
  render(
    <WriteScreen data={sample} embedder={failedEmbedder} now={() => new Date(2026, 10, 25)} />,
  );
const searchBox = () => screen.getByRole("textbox", { name: "검색어" });
const search = async (q: string) => {
  await user.clear(searchBox());
  await user.type(searchBox(), `${q}{Enter}`);
};
const card = (title: string) => screen.getByText(title).closest("section") as HTMLElement;
const sourceCard = () => card("선택한 기안 원문");
const changeCard = () => card("이번에 바뀌는 내용");

beforeEach(() => vi.mocked(appendUsage).mockClear());
afterEach(cleanup);

test("검색어가 비어 있으면 [검색]이 비활성", () => {
  renderWrite();
  expect(screen.getByRole("button", { name: "검색" })).toBeDisabled();
  expect(screen.getByText("예: 강사 수당 지급 품의, 진로 특강 결과 보고")).toBeInTheDocument();
});

test("검색 → 결과 목록 → 원문 강조 → 입력란", async () => {
  renderWrite();
  await search("AI 해커톤 운영 계획");
  const items = await screen.findAllByTestId("result-item");
  expect(items.length).toBeGreaterThanOrEqual(3);
  expect(items.length).toBeLessThanOrEqual(5);
  expect(screen.getByRole("listbox", { name: "유사한 과거 기안" })).toBeInTheDocument();
  expect(items[0]).toHaveTextContent("2025학년도 2학기 AI 해커톤 운영 계획");
  expect(items[0]).toHaveTextContent("2025 · 운영 계획 · 창의융합부");
  expect(items[0]).toHaveTextContent("유사도 높음");
  expect(items[0]).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("키워드 검색 사용 중")).toBeInTheDocument();
  expect(
    screen.getByText("노란색으로 표시된 부분은 이번 기안에서 수정이 필요한 항목입니다."),
  ).toBeInTheDocument();

  expect(within(sourceCard()).getAllByTestId("highlight-field").length).toBeGreaterThanOrEqual(7);
  expect(within(sourceCard()).getByRole("table")).toBeInTheDocument();

  const inputs = within(changeCard()).getAllByRole("textbox");
  expect(inputs[0]).toHaveAccessibleName("행사명");
  expect(inputs[0]).toHaveValue("AI 해커톤");
  expect(within(changeCard()).getByText("과거 기안과 같음")).toBeInTheDocument();
  expect(
    within(changeCard()).getAllByPlaceholderText("비워 두면 [확인 필요]로 표시됩니다").length,
  ).toBeGreaterThan(0);
  expect(within(changeCard()).getByText("2026학년도 자동 적용")).toBeInTheDocument();

  await user.click(within(changeCard()).getByRole("button", { name: "그대로 사용" }));
  expect(within(changeCard()).queryByText("과거 기안과 같음")).not.toBeInTheDocument();
});

test("행사명을 고치면 확정되고, 다른 기안을 고르면 입력이 초기화된다", async () => {
  renderWrite();
  await search("AI 해커톤 운영 계획");
  const items = await screen.findAllByTestId("result-item");
  await user.type(within(changeCard()).getByRole("textbox", { name: "행사명" }), "X");
  expect(within(changeCard()).queryByText("과거 기안과 같음")).not.toBeInTheDocument();
  await user.click(items[1]);
  expect(items[1]).toHaveAttribute("aria-selected", "true");
  expect(within(changeCard()).getByText("과거 기안과 같음")).toBeInTheDocument();
});

test("학년도 칩을 누르면 숫자를 고칠 수 있다", async () => {
  renderWrite();
  await search("AI 해커톤 운영 계획");
  await screen.findAllByTestId("result-item");
  await user.click(within(changeCard()).getByRole("button", { name: "2026학년도 자동 적용" }));
  const year = within(changeCard()).getByRole("spinbutton");
  expect(year).toHaveValue(2026);
  await user.clear(year);
  await user.type(year, "2027");
  expect(
    within(changeCard()).getByRole("button", { name: "2027학년도 자동 적용" }),
  ).toBeInTheDocument();
});

test("학년도를 고친 뒤 다른 기안을 고르면 자동 학년도로 돌아가고 열린 입력란이 남지 않는다", async () => {
  renderWrite();
  await search("AI 해커톤 운영 계획");
  const items = await screen.findAllByTestId("result-item");
  await user.click(within(changeCard()).getByRole("button", { name: "2026학년도 자동 적용" }));
  const year = within(changeCard()).getByRole("spinbutton");
  await user.clear(year);
  await user.type(year, "2027");
  expect(
    within(changeCard()).getByRole("button", { name: "2027학년도 자동 적용" }),
  ).toBeInTheDocument();
  await user.click(items[1]);
  expect(
    within(changeCard()).getByRole("button", { name: "2026학년도 자동 적용" }),
  ).toBeInTheDocument();
  expect(within(changeCard()).queryByRole("spinbutton")).not.toBeInTheDocument();
});

test("찾지 못함 → 유형 선택 → 기본 서식", async () => {
  renderWrite();
  await search("급식실 방역 소독");
  expect(await screen.findByText("유사한 기안을 찾지 못했습니다")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "운영 계획" }));
  expect(within(sourceCard()).getAllByTestId("highlight-field").length).toBeGreaterThan(0);
  expect(within(changeCard()).getAllByRole("textbox").length).toBeGreaterThan(0);
});

test("찾지 못함 → 유형 선택: 기본 서식과 그 유형의 최근 기안 10건을 유사도 표지 없이 보여 준다", async () => {
  renderWrite();
  await search("급식실 방역 소독");
  await screen.findByText("유사한 기안을 찾지 못했습니다");
  await user.click(screen.getByRole("button", { name: "운영 계획" }));
  expect(screen.getByRole("button", { name: "운영 계획" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("이 유형의 최근 기안")).toBeInTheDocument();
  const list = screen.getByRole("listbox", { name: "이 유형의 최근 기안" });
  const options = within(list).getAllByRole("option");
  expect(options).toHaveLength(11);
  expect(options[0]).toHaveTextContent("기본 서식");
  expect(options[0]).toHaveAttribute("aria-selected", "true");
  const ids = [
    "d-0010",
    "d-0007",
    "d-0001",
    "d-0003",
    "d-0013",
    "d-0005",
    "d-0011",
    "d-0009",
    "d-0008",
    "d-0006",
  ];
  const titles = ids.map((id) => sample.loaded.documents.find((d) => d.id === id)!.title);
  expect(options.slice(1).map((o) => within(o).getByText(/운영 계획$/).textContent)).toEqual(
    titles,
  );
  expect(list).not.toHaveTextContent("유사도");

  await user.click(options[3]); // d-0001
  expect(
    within(screen.getByRole("listbox", { name: "이 유형의 최근 기안" })).getAllByRole("option")[3],
  ).toHaveAttribute("aria-selected", "true");
  expect(sourceCard()).toHaveTextContent(titles[2]); // the title is split by highlighted fields
  expect(within(changeCard()).getByRole("button", { name: "그대로 사용" })).toBeInTheDocument();

  await search("AI 해커톤 운영 계획");
  await screen.findAllByTestId("result-item");
  expect(screen.queryByText("이 유형의 최근 기안")).not.toBeInTheDocument();
});

test("찾지 못한 뒤에 고른 유형만 기록하고 검색어는 기록하지 않는다", async () => {
  renderWrite();
  await search("급식실 방역 소독");
  await screen.findByText("유사한 기안을 찾지 못했습니다");
  await user.click(screen.getByRole("button", { name: "결과 보고" }));
  const calls = vi.mocked(appendUsage).mock.calls.map((c) => c[0]);
  expect(calls).toContainEqual({
    type: "typePick",
    at: expect.any(String),
    typeId: "result-report",
  });
  expect(JSON.stringify(calls)).not.toContain("급식실");
});

test("목록만 있는 기안을 선택하면 안내를 표시하고 입력과 [초안 만들기]를 막는다", async () => {
  renderWrite();
  await search("AI 해커톤 운영 계획");
  await screen.findAllByTestId("result-item");
  expect(within(changeCard()).getByRole("button", { name: "초안 만들기" })).toBeEnabled();

  // d-0012 has no body: reach it through a query that finds it.
  const noBody = sample.loaded.documents.find((d) => d.id === "d-0012")!;
  await search(noBody.title);
  const items = await screen.findAllByTestId("result-item");
  const target = items.find((i) => i.textContent?.includes(noBody.title))!;
  await user.click(target);
  expect(within(sourceCard()).getByText(/학생자치부-1270/)).toBeInTheDocument();
  expect(within(sourceCard()).getByText("K-에듀파인에서 원문을 열어 주세요")).toBeInTheDocument();
  expect(within(changeCard()).getByRole("button", { name: "초안 만들기" })).toBeDisabled();
  for (const box of within(changeCard()).getAllByRole("textbox")) expect(box).toBeDisabled();
});

test("검색할 때마다 사용 기록을 남기되 검색어는 담지 않는다", async () => {
  renderWrite();
  await search("AI 해커톤 운영 계획");
  await screen.findAllByTestId("result-item");
  await search("급식실 방역 소독");
  await screen.findByText("유사한 기안을 찾지 못했습니다");
  const calls = vi.mocked(appendUsage).mock.calls.map((c) => c[0]);
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatchObject({ type: "search", mode: "keyword", topLevel: "high" });
  expect(calls[1]).toMatchObject({
    type: "search",
    mode: "keyword",
    resultCount: 0,
    topLevel: "none",
  });
  expect(JSON.stringify(calls)).not.toContain("해커톤");
});

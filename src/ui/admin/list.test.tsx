// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../App";
import { REGISTER_COLUMNS } from "../../core/admin/types";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import { loadAdmin } from "../../storage/adminDb";
import { STORAGE_ERROR, UNREADABLE } from "../teacher/useDataFile";
import { sourcePath } from "../../../fixtures/admin/sources";
import { buildOdt } from "../../../fixtures/lib/odt";
import sampleFile from "../../../fixtures/dist/gian-sample-2026-11.json";

function fakeEmbedder(): EmbedderClient {
  const state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    load: vi.fn(),
    embedQuery: vi.fn(),
    embedPassages: vi.fn(),
  };
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const registerCsv = () =>
  new File(
    [readFileSync(join(ROOT, "fixtures/admin/register-2026-11.csv"))],
    "register-2026-11.csv",
    { type: "text/csv" },
  );
const csvText = (name: string, text: string) => new File([text], name, { type: "text/csv" });
function bodyFile(docNumber: string): File {
  const path = sourcePath(docNumber);
  return new File([readFileSync(path)], basename(path));
}
const BODY_NUMBERS = ["가상고등학교-10001", "가상고등학교-10015", "가상고등학교-10027"];
const jsonFile = (obj: unknown) =>
  new File([JSON.stringify(obj)], "data.json", { type: "application/json" });

const CSV_INPUT = "문서등록대장 CSV 불러오기 입력";
const BODY_INPUT = "본문 파일 불러오기 입력";
const DATA_INPUT = "기존 데이터 파일 불러오기 입력";
const table = () => screen.getByRole("table", { name: "문서등록대장 목록" });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  window.location.hash = "#/admin";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function renderAdmin() {
  const user = userEvent.setup();
  render(<App embedder={fakeEmbedder()} />);
  await screen.findByRole("button", { name: "문서등록대장 CSV 불러오기" });
  return user;
}

async function importRegister(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(screen.getByLabelText(CSV_INPUT), registerCsv());
  await screen.findByText("기안 47건을 목록에 추가했습니다.");
}

test("관리자 화면의 제목과 상단 이동", async () => {
  await renderAdmin();
  expect(screen.getByRole("heading", { name: "변환·검수" })).toBeInTheDocument();
  const nav = screen.getByRole("navigation");
  expect(within(nav).getByRole("link", { name: "목록" })).toHaveAttribute("href", "#/admin");
  expect(within(nav).getByRole("link", { name: "기본 서식" })).toHaveAttribute(
    "href",
    "#/admin/types",
  );
  expect(within(nav).getByRole("link", { name: "내보내기" })).toHaveAttribute(
    "href",
    "#/admin/export",
  );
  expect(within(nav).getByRole("link", { name: "작업 설정" })).toHaveAttribute(
    "href",
    "#/admin/settings",
  );
  expect(within(nav).getByRole("link", { name: "선생님용 화면" })).toHaveAttribute("href", "#/");
  expect(
    screen.getByText("목록 0건 · 선택 0건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
});

test("CP949 문서등록대장을 불러오고, 다시 불러오면 이미 있던 기안은 건너뜀", async () => {
  const user = await renderAdmin();
  await importRegister(user);
  expect(
    screen.getByText("목록 47건 · 선택 36건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
  expect(within(table()).getAllByRole("row")).toHaveLength(48);
  expect(
    within(table())
      .getAllByRole("columnheader")
      .map((h) => h.textContent),
  ).toEqual(["선택", ...REGISTER_COLUMNS, "표지", "상태", "삭제"]);
  expect(screen.getByText("1 / 1쪽")).toBeInTheDocument();

  await user.upload(screen.getByLabelText(CSV_INPUT), registerCsv());
  expect(
    await screen.findByText(
      "기안 0건을 목록에 추가했습니다. 이미 있던 기안 47건은 건너뛰었습니다.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText("목록 47건 · 선택 36건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
});

test("결재유형으로 거르고, 선택한 기안만 보기", async () => {
  const user = await renderAdmin();
  await importRegister(user);
  const select = screen.getByLabelText("결재유형");
  expect(
    within(select)
      .getAllByRole("option")
      .map((o) => o.textContent),
  ).toEqual(["전체", "생산", "접수"]);
  await user.selectOptions(select, "접수");
  expect(within(table()).getAllByRole("row")).toHaveLength(5);
  for (const row of within(table()).getAllByRole("row").slice(1))
    expect(within(row).getByText("접수", { selector: "span" })).toBeInTheDocument();
  await user.selectOptions(select, "전체");
  await user.click(screen.getByRole("checkbox", { name: "선택한 기안만" }));
  expect(within(table()).getAllByRole("row")).toHaveLength(37);
  expect(screen.getByLabelText("연계유형")).toBeInTheDocument();
  expect(screen.getByLabelText("공개구분")).toBeInTheDocument();
  expect(screen.getByLabelText("처리상태")).toBeInTheDocument();
});

test("직접 바꾼 선택은 다시 불러와도, 화면을 다시 열어도 유지", async () => {
  const user = await renderAdmin();
  await importRegister(user);
  const box = () => screen.getByRole("checkbox", { name: "2023학년도 코딩 캠프 운영 계획 선택" });
  expect(box()).not.toBeChecked();
  await user.click(box());
  expect(
    await screen.findByText("목록 47건 · 선택 37건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
  expect(box()).toBeChecked();
  await user.upload(screen.getByLabelText(CSV_INPUT), registerCsv());
  await screen.findByText(/이미 있던 기안 47건은 건너뛰었습니다/);
  expect(box()).toBeChecked();
  cleanup();
  await renderAdmin();
  expect(
    await screen.findByText("목록 47건 · 선택 37건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
  expect(box()).toBeChecked();
});

test("제목을 누르면 작업 문서를 만들고 검수 화면으로 이동", async () => {
  const user = await renderAdmin();
  await importRegister(user);
  await user.click(screen.getByRole("button", { name: "2025학년도 2학기 AI 해커톤 운영 계획" }));
  await vi.waitFor(() => expect(window.location.hash).toMatch(/^#\/admin\/doc\/d-0001$/));
  window.location.hash = "#/admin";
  await user.click(
    await screen.findByRole("button", { name: "2025학년도 2학기 AI 해커톤 운영 계획" }),
  );
  await vi.waitFor(() => expect(window.location.hash).toBe("#/admin/doc/d-0001")); // 같은 작업 문서를 다시 연다
});

test("열 이름이 다른 CSV는 열 대응 화면에서 고른 뒤 불러옴", async () => {
  const user = await renderAdmin();
  await user.upload(
    screen.getByLabelText(CSV_INPUT),
    csvText(
      "other.csv",
      "번호,제목,일자\r\n가상고등학교-20001,2026학년도 봄 행사 운영 계획,2026.3.2\r\n",
    ),
  );
  const load = await screen.findByRole("button", { name: "불러오기" });
  expect(load).toBeDisabled();
  expect(
    within(screen.getByLabelText("제목 (필수)"))
      .getAllByRole("option")
      .map((o) => o.textContent),
  ).toEqual(["(없음)", "번호", "제목", "일자"]);
  expect(screen.getByLabelText("제목 (필수)")).toHaveDisplayValue("제목");
  expect(screen.getByLabelText("결재유형")).toHaveDisplayValue("(없음)");
  await user.selectOptions(screen.getByLabelText("문서번호 (필수)"), "번호");
  expect(load).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("등록일자 (필수)"), "일자");
  await user.click(load);
  expect(await screen.findByText("기안 1건을 목록에 추가했습니다.")).toBeInTheDocument();
  expect(
    screen.getByText("목록 1건 · 선택 1건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "2026학년도 봄 행사 운영 계획" })).toBeInTheDocument();
});

test("함께 고른 파일들의 열 이름이 다르면 거절", async () => {
  const user = await renderAdmin();
  await user.upload(screen.getByLabelText(CSV_INPUT), [
    registerCsv(),
    csvText("other.csv", "번호,제목,일자\n"),
  ]);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "함께 불러온 파일들의 열 이름이 서로 다릅니다. 파일을 하나씩 불러와 주세요.",
  );
  expect(
    screen.getByText("목록 0건 · 선택 0건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
});

test("한 쪽에 100행씩 나누어 보여 줌", async () => {
  const user = await renderAdmin();
  const lines = Array.from(
    { length: 150 },
    (_, i) =>
      `가상고등학교-${30000 + i},생산,행사 ${i} 계획,이가상,박가상,2026-03-02,일반,공개,,내부결재,완료,미게시,미공람,`,
  );
  await user.upload(
    screen.getByLabelText(CSV_INPUT),
    csvText("big.csv", [REGISTER_COLUMNS.join(","), ...lines].join("\n")),
  );
  await screen.findByText("기안 150건을 목록에 추가했습니다.");
  expect(screen.getByText("1 / 2쪽")).toBeInTheDocument();
  expect(within(table()).getAllByRole("row")).toHaveLength(101);
  expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.getByText("2 / 2쪽")).toBeInTheDocument();
  expect(within(table()).getAllByRole("row")).toHaveLength(51);
  expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
});

test("본문 파일을 여러 개 고르면 문서번호로 찾아 넣고, 넣지 못한 파일은 이유를 알림", async () => {
  const user = await renderAdmin();
  expect(
    screen.getByText(
      "K-에듀파인의 'PC에 저장'으로 받은 파일을 여러 개 한꺼번에 고를 수 있습니다. 본문 파일(.odt)만 사용합니다.",
    ),
  ).toBeInTheDocument();
  await importRegister(user);
  const hox = new File(
    ["x"],
    "(가상고등학교-10001 (정보)) 2025학년도 2학기 AI 해커톤 운영 계획.hox",
  );
  const pdf = new File(
    ["x"],
    "(가상고등학교-10001 (본문)) 2025학년도 2학기 AI 해커톤 운영 계획.pdf",
  );
  const notListedName = "(가상고등학교-19999 (본문)) 목록에 없는 기안.odt";
  const notListed = new File(
    [
      buildOdt({
        title: "목록에 없는 기안",
        docNumber: "가상고등학교-19999",
        body: [{ type: "p", text: "가. 내용" }],
      }) as BlobPart,
    ],
    notListedName,
  );
  await user.upload(screen.getByLabelText(BODY_INPUT), [
    ...BODY_NUMBERS.map(bodyFile),
    hox,
    pdf,
    notListed,
  ]);
  expect(
    await screen.findByText(
      "본문 3건을 넣었습니다. 본문 파일이 아닌 2개(.hox, .pdf 등)는 건너뛰었습니다.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(
    `${notListedName}: 목록에 없는 기안입니다. 문서등록대장을 먼저 불러오거나 기안 직접 추가로 만든 뒤 검수 화면에서 넣어 주세요.`,
  );
  expect(
    screen.getByText("목록 47건 · 선택 36건 · 본문 입력 3건 · 검수 완료 0건"),
  ).toBeInTheDocument();
  const row = screen
    .getByRole("button", { name: "2025학년도 2학기 AI 해커톤 운영 계획" })
    .closest("tr")!;
  expect(within(row).getByText("본문 입력됨")).toBeInTheDocument();

  await user.upload(screen.getByLabelText(BODY_INPUT), BODY_NUMBERS.map(bodyFile));
  expect(await screen.findByText("본문 0건을 넣었습니다.")).toBeInTheDocument();
  expect(
    within(screen.getByRole("alert")).getAllByText(
      /이미 본문이 있습니다\. 바꾸려면 검수 화면에서 넣어 주세요\.$/,
    ),
  ).toHaveLength(3);
});

test("기안 직접 추가는 제목과 등록일자가 있어야 하고, 목록에 없는 기안 표에 보임", async () => {
  const user = await renderAdmin();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(screen.getByRole("button", { name: "추가" }));
  expect(screen.getByRole("alert")).toHaveTextContent("제목과 등록일자를 입력해 주세요.");
  await user.type(screen.getByLabelText("제목"), "2026학년도 신규 행사 운영 계획");
  await user.click(screen.getByRole("button", { name: "추가" }));
  expect(screen.getByRole("alert")).toHaveTextContent("제목과 등록일자를 입력해 주세요.");
  await user.type(screen.getByLabelText("등록일자"), "2026-03-02");
  await user.click(screen.getByRole("button", { name: "추가" }));
  await vi.waitFor(() => expect(window.location.hash).toBe("#/admin/doc/d-0001"));

  window.location.hash = "#/admin";
  const others = await screen.findByRole("table", { name: "목록에 없는 기안" });
  const row = within(others)
    .getByRole("link", { name: "2026학년도 신규 행사 운영 계획" })
    .closest("tr")!;
  expect(within(row).getByRole("link")).toHaveAttribute("href", "#/admin/doc/d-0001");
  expect(within(row).getByText("본문 없음")).toBeInTheDocument();
  await user.click(within(row).getByRole("button", { name: "삭제" }));
  await vi.waitFor(() =>
    expect(screen.queryByRole("table", { name: "목록에 없는 기안" })).not.toBeInTheDocument(),
  );
});

test("기존 데이터 파일을 불러오면 불러온 기안이 되고, 기본 서식이 있으면 바꾸기 전에 확인", async () => {
  const user = await renderAdmin();
  await user.upload(
    screen.getByLabelText(DATA_INPUT),
    new File(["{ 깨진"], "x.json", { type: "application/json" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("데이터 파일을 읽을 수 없습니다");

  await user.upload(screen.getByLabelText(DATA_INPUT), jsonFile(sampleFile));
  const withBody = sampleFile.documents.filter((d) => d.body !== null).length;
  expect(
    await screen.findByText(`목록 0건 · 선택 0건 · 본문 입력 ${withBody}건 · 검수 완료 36건`),
  ).toBeInTheDocument();
  const others = screen.getByRole("table", { name: "목록에 없는 기안" });
  expect(within(others).getAllByRole("row")).toHaveLength(37);
  expect(within(others).getAllByText("불러온 기안")).toHaveLength(36);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.upload(screen.getByLabelText(DATA_INPUT), jsonFile({ ...sampleFile, documents: [] }));
  await vi.waitFor(() =>
    expect(confirm).toHaveBeenCalledWith("기본 서식을 불러온 파일의 것으로 바꿉니다. 계속할까요?"),
  );
  expect(
    within(screen.getByRole("table", { name: "목록에 없는 기안" })).getAllByRole("row"),
  ).toHaveLength(37);

  // 새 id는 불러온 기안의 가장 큰 번호(d-0036) 다음부터
  await user.type(screen.getByLabelText("제목"), "2026학년도 신규 행사 운영 계획");
  await user.type(screen.getByLabelText("등록일자"), "2026-03-02");
  await user.click(screen.getByRole("button", { name: "추가" }));
  await vi.waitFor(() => expect(window.location.hash).toBe("#/admin/doc/d-0037"));
});

test("목록에 있는 기안의 작업 문서도 삭제할 수 있고, 목록의 행은 남아 본문 없음으로 돌아감", async () => {
  const user = await renderAdmin();
  await user.upload(screen.getByLabelText(DATA_INPUT), jsonFile(sampleFile));
  await screen.findByRole("table", { name: "목록에 없는 기안" });
  const target = sampleFile.documents.find((d) => d.docNumber === "학생자치부-1270")!;
  const values: Record<string, string> = {
    문서번호: target.docNumber!,
    결재유형: "생산",
    제목: target.title,
    등록일자: target.producedOn,
  };
  const csv = `${REGISTER_COLUMNS.join(",")}\n${REGISTER_COLUMNS.map((c) => values[c] ?? "").join(",")}\n`;
  await user.upload(screen.getByLabelText(CSV_INPUT), csvText("register.csv", csv));
  await screen.findByText("기안 1건을 목록에 추가했습니다.");

  const row = within(table()).getByRole("button", { name: target.title }).closest("tr")!;
  expect(within(row).getByText("불러온 기안")).toBeInTheDocument();
  const remove = within(row).getByRole("button", { name: `${target.title} 작업 문서 삭제` });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.click(remove);
  expect(confirm).toHaveBeenCalledWith(
    `「${target.title}」 작업 문서를 삭제합니다. 되돌릴 수 없습니다. 계속할까요?`,
  );
  expect((await loadAdmin()).docs.some((d) => d.id === target.id)).toBe(true);

  confirm.mockReturnValue(true);
  await user.click(remove);
  await vi.waitFor(() => expect(within(row).getByText("본문 없음")).toBeInTheDocument());
  expect(
    within(row).queryByRole("button", { name: `${target.title} 작업 문서 삭제` }),
  ).not.toBeInTheDocument();
  const after = await loadAdmin();
  expect(after.docs.some((d) => d.id === target.id)).toBe(false);
  expect(after.rows.map((r) => r.docNumber)).toEqual([target.docNumber]);

  await user.click(within(screen.getByRole("navigation")).getByRole("link", { name: "내보내기" }));
  expect(
    await screen.findByText(`내보낼 기안 ${sampleFile.documents.length - 1}건`),
  ).toBeInTheDocument();
});

test("저장소를 열 수 없으면 안내를 표시", async () => {
  vi.spyOn(indexedDB, "open").mockImplementation(() => {
    throw new Error("blocked");
  });
  render(<App embedder={fakeEmbedder()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(STORAGE_ERROR);
});

test("관리자의 다른 쪽은 경로만 연결되어 있음", async () => {
  window.location.hash = "#/admin/types";
  render(<App embedder={fakeEmbedder()} />);
  expect(await screen.findByRole("heading", { name: "기본 서식" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "데이터 파일 선택" })).not.toBeInTheDocument();
});

test("불러온 파일의 id가 직접 만든 작업 문서와 같으면 작업 문서를 새 id로 옮기고 덮어쓰지 않음", async () => {
  const user = await renderAdmin();
  await user.type(screen.getByLabelText("제목"), "2026학년도 신규 행사 운영 계획");
  await user.type(screen.getByLabelText("등록일자"), "2026-03-02");
  await user.click(screen.getByRole("button", { name: "추가" }));
  await vi.waitFor(() => expect(window.location.hash).toBe("#/admin/doc/d-0001"));
  window.location.hash = "#/admin";
  await user.upload(await screen.findByLabelText(DATA_INPUT), jsonFile(sampleFile));

  const fileDoc = sampleFile.documents.find((d) => d.id === "d-0001")!;
  const check = async () => {
    const others = await screen.findByRole("table", { name: "목록에 없는 기안" });
    await vi.waitFor(() => expect(within(others).getAllByRole("row")).toHaveLength(38));
    expect(
      within(others).getByRole("link", { name: "2026학년도 신규 행사 운영 계획" }),
    ).toHaveAttribute("href", "#/admin/doc/d-0037");
    expect(within(others).getByRole("link", { name: fileDoc.title })).toHaveAttribute(
      "href",
      "#/admin/doc/d-0001",
    );
  };
  await check();
  cleanup();
  await renderAdmin(); // 저장소에도 같은 결과가 남는다
  await check();
});

test("읽을 수 없는 파일은 저장소 안내가 아니라 파일의 문제를 알림", async () => {
  const user = await renderAdmin();
  const unreadable = (file: File) => {
    Object.defineProperty(file, "text", { value: () => Promise.reject(new Error("io")) });
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.reject(new Error("io")) });
    return file;
  };
  await user.upload(screen.getByLabelText(DATA_INPUT), unreadable(jsonFile(sampleFile)));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(UNREADABLE);
  expect(alert).not.toHaveTextContent(STORAGE_ERROR);

  await user.upload(screen.getByLabelText(CSV_INPUT), unreadable(registerCsv()));
  await vi.waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "register-2026-11.csv: 파일을 읽을 수 없습니다.",
    ),
  );
  expect(screen.getByRole("alert")).not.toHaveTextContent(STORAGE_ERROR);
});

test("작업 중에 저장소에 쓸 수 없으면 저장소 안내를 표시", async () => {
  const user = await renderAdmin();
  vi.spyOn(indexedDB, "open").mockImplementation(() => {
    throw new Error("blocked");
  });
  await user.upload(screen.getByLabelText(CSV_INPUT), registerCsv());
  expect(await screen.findByRole("alert")).toHaveTextContent(STORAGE_ERROR);
  expect(
    screen.getByText("목록 0건 · 선택 0건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
});

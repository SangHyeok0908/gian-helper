// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../App";
import { ADMIN } from "../../config";
import type { DataFile } from "../../core/types";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import { loadAdmin } from "../../storage/adminDb";
import { loadData, replaceData } from "../../storage/teacherDb";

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
const CLEAR_CONFIRM =
  "작업 내용을 모두 삭제합니다. 가려지지 않은 원문, 목록, 기본 서식이 이 PC에서 지워지며 되돌릴 수 없습니다.";
const REAPPLY_CONFIRM =
  "모든 행의 선택을 처음 선택 규칙으로 다시 정합니다. 직접 바꾼 선택은 사라집니다.";
const flagCount = () => screen.queryAllByText("민감 업무", { selector: "span" }).length;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  window.location.hash = "#/admin";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openSettings() {
  const user = userEvent.setup();
  render(<App embedder={fakeEmbedder()} />);
  await screen.findByRole("button", { name: "문서등록대장 CSV 불러오기" });
  await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), registerCsv());
  await screen.findByText("기안 47건을 목록에 추가했습니다.");
  return user;
}
const goto = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(within(screen.getByRole("navigation")).getByRole("link", { name }));
const section = (name: string) =>
  within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);

test("민감 단어는 빈 줄과 앞뒤 공백, 중복을 없애고 저장", async () => {
  const user = await openSettings();
  await goto(user, "작업 설정");
  const words = section("민감한 업무 영역의 단어");
  const box = words.getByLabelText("민감한 업무 영역의 단어");
  await user.clear(box);
  await user.type(box, "코딩{enter}{enter} 캠프 {enter}코딩");
  await user.click(words.getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  expect((await loadAdmin()).settings.sensitiveWords).toEqual(["코딩", "캠프"]);
});

test("작업 설정에는 이름 목록 입력란이 없음", async () => {
  const user = await openSettings();
  await goto(user, "작업 설정");
  await screen.findByRole("heading", { name: "데이터 파일 정보" });
  expect(screen.queryByText("이름 목록")).not.toBeInTheDocument();
});

test("학교 이름과 데이터 버전 저장, 버전 형식 검사", async () => {
  const user = await openSettings();
  await goto(user, "작업 설정");
  const info = section("데이터 파일 정보");
  expect(info.getByText("예: 2026-11")).toBeInTheDocument();
  const version = info.getByLabelText("데이터 버전");
  await user.clear(version);
  await user.type(version, "2026/11");
  const stored = (await loadAdmin()).settings.dataVersion;
  await user.click(info.getByRole("button", { name: "저장" }));
  expect(
    await screen.findByText("데이터 버전은 2026-11처럼 연도와 월로 입력해 주세요."),
  ).toBeInTheDocument();
  expect((await loadAdmin()).settings.dataVersion).toBe(stored);
  await user.clear(version);
  await user.type(version, "2026-11");
  await user.clear(info.getByLabelText("학교 이름"));
  await user.type(info.getByLabelText("학교 이름"), "새가상고등학교");
  await user.click(info.getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  const { settings } = await loadAdmin();
  expect([settings.school, settings.dataVersion]).toEqual(["새가상고등학교", "2026-11"]);
});

test("민감 단어를 저장하면 표지가 늘고, 처음 선택 다시 적용으로 선택 30건", async () => {
  const user = await openSettings();
  const before = (await screen.findAllByText("민감 업무", { selector: "span" })).length;
  await goto(user, "작업 설정");
  const words = section("민감한 업무 영역의 단어");
  await user.type(words.getByLabelText("민감한 업무 영역의 단어"), "{enter}코딩");
  await user.click(words.getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(words.getByRole("button", { name: "처음 선택 다시 적용" }));
  expect(confirm).toHaveBeenCalledWith(REAPPLY_CONFIRM);
  await goto(user, "목록");
  expect(await screen.findByText(/목록 47건 · 선택 30건/)).toBeInTheDocument();
  expect(flagCount() - before).toBe(7);
});

test("작업 내용 모두 삭제: 취소하면 그대로, 확인하면 목록이 비고 선생님용 저장소는 그대로", async () => {
  const data: DataFile = {
    format: "gian-data",
    formatVersion: 1,
    dataVersion: "v1",
    school: "가상고",
    createdAt: "2026-11-01T00:00:00Z",
    embedding: { model: "m", dtype: "q8", dim: 2, encoding: "base64-float32le", textRule: "r" },
    docTypes: [],
    documents: [],
  };
  await replaceData(data);
  const user = await openSettings();
  await goto(user, "작업 설정");
  const clear = section("작업 내용 삭제");
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.click(clear.getByRole("button", { name: "작업 내용 모두 삭제" }));
  expect(confirm).toHaveBeenCalledWith(CLEAR_CONFIRM);
  expect((await loadAdmin()).rows).toHaveLength(47);

  confirm.mockReturnValue(true);
  await user.click(clear.getByRole("button", { name: "작업 내용 모두 삭제" }));
  await screen.findByText("작업 내용을 모두 삭제했습니다.");
  expect((await loadAdmin()).rows).toHaveLength(0);
  expect((await loadData())?.meta.dataVersion).toBe("v1");
  await goto(user, "목록");
  expect(
    await screen.findByText("목록 0건 · 선택 0건 · 본문 입력 0건 · 검수 완료 0건"),
  ).toBeInTheDocument();
});

test("작업 내용을 지운 뒤에도 문서 번호는 이어서 발급하고, 설정을 저장해도 되돌아가지 않음", async () => {
  const user = await openSettings();
  const table = () => screen.getByRole("table", { name: "문서등록대장 목록" });
  await user.click(within(table()).getAllByRole("button")[0]);
  await vi.waitFor(() => expect(window.location.hash).toBe("#/admin/doc/d-0001"));
  await goto(user, "작업 설정");
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(section("작업 내용 삭제").getByRole("button", { name: "작업 내용 모두 삭제" }));
  await screen.findByText("작업 내용을 모두 삭제했습니다.");
  expect((await loadAdmin()).docs).toEqual([]);
  await user.click(section("민감한 업무 영역의 단어").getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  expect((await loadAdmin()).settings.lastDocSerial).toBe(1);

  await goto(user, "목록");
  await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), registerCsv());
  await screen.findByText("기안 47건을 목록에 추가했습니다.");
  await user.click(within(table()).getAllByRole("button")[0]);
  await vi.waitFor(() => expect(window.location.hash).toBe("#/admin/doc/d-0002"));
});

test("작업 내용을 지운 뒤에는 민감 단어 입력란이 기본 단어를 보여 주고, 저장해도 기본 단어가 유지됨", async () => {
  const user = await openSettings();
  await goto(user, "작업 설정");
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(section("작업 내용 삭제").getByRole("button", { name: "작업 내용 모두 삭제" }));
  await screen.findByText("작업 내용을 모두 삭제했습니다.");
  const words = section("민감한 업무 영역의 단어");
  expect(words.getByLabelText("민감한 업무 영역의 단어")).toHaveValue(
    ADMIN.sensitiveWords.join("\n"),
  );
  await user.click(words.getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  expect((await loadAdmin()).settings.sensitiveWords).toEqual([...ADMIN.sensitiveWords]);
});

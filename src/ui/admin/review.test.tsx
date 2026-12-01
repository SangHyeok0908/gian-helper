// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strToU8, zipSync } from "fflate";
import { App } from "../../App";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import { loadAdmin } from "../../storage/adminDb";
import { REGISTER_COLUMNS } from "../../core/admin/types";
import { sourcePath } from "../../../fixtures/admin/sources";
import { buildOdt } from "../../../fixtures/lib/odt";
import sampleFile from "../../../fixtures/dist/gian-sample-2026-11.json";

function fakeEmbedder(): EmbedderClient {
  const state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  return { getState: () => state, subscribe: () => () => undefined, load: vi.fn(), embedQuery: vi.fn(), embedPassages: vi.fn() };
}

type User = ReturnType<typeof userEvent.setup>;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const registerCsv = () => new File([readFileSync(join(ROOT, "fixtures/admin/register-2026-11.csv"))], "register-2026-11.csv", { type: "text/csv" });
const jsonFile = (obj: unknown) => new File([JSON.stringify(obj)], "data.json", { type: "application/json" });
function bodyFile(docNumber: string): File {
  const path = sourcePath(docNumber);
  return new File([readFileSync(path)], basename(path));
}
/** An .odt whose content has no 본문 bookmarks. */
function noBookmarkOdt(): File {
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:text><text:p>책갈피 없는 문단</text:p></office:text></office:body></office:document-content>`;
  const zip = zipSync({ mimetype: [strToU8("application/vnd.oasis.opendocument.text"), { level: 0 }], "content.xml": strToU8(content) });
  return new File([zip as BlobPart], "(가상고등학교-10001 (본문)) 책갈피 없음.odt");
}

const N15 = "가상고등학교-10015";
const T15 = "2024학년도 진로 특강 외부 강사 수당 지급 품의";
const BODY_INPUT = "본문 파일 선택 입력";

const unitElement = (key: string) => document.querySelector(`[data-unit="${key}"]`) as HTMLElement;
const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);
const statusTag = () => screen.getByTestId("doc-status");
const stored = async (docNumber: string) => (await loadAdmin()).docs.find((d) => d.docNumber === docNumber);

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

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  window.location.hash = "#/admin";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function renderAdmin(): Promise<User> {
  const user = userEvent.setup();
  render(<App embedder={fakeEmbedder()} />);
  await screen.findByRole("button", { name: "문서등록대장 CSV 불러오기" });
  return user;
}

async function importSample(user: User) {
  await user.upload(screen.getByLabelText("기존 데이터 파일 불러오기 입력"), jsonFile(sampleFile));
  await screen.findByRole("table", { name: "목록에 없는 기안" });
}

async function openRow(user: User, title: string) {
  await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), registerCsv());
  await screen.findByText("기안 47건을 목록에 추가했습니다.");
  await user.click(screen.getByRole("button", { name: title }));
  await screen.findByRole("heading", { name: title, level: 2 });
}

/** d-0015: 유형이 있는 상태에서 본문을 넣고, 후보를 모두 처리하고, 제목의 「진로 특강」을 주제 항목으로 지정한다. */
async function prepare15(): Promise<User> {
  const user = await renderAdmin();
  await importSample(user);
  await openRow(user, T15);
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile(N15));
  expect(await screen.findByText("개인정보 후보 4건")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "개인정보 후보 모두 가리기" }));
  expect(screen.getByText("개인정보 후보 0건")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "강조 항목 후보 모두 확정" }));
  expect(screen.getByText("강조 항목 후보 0건")).toBeInTheDocument();

  selectText(unitElement("title"), "진로 특강");
  expect(screen.getByText("선택한 글자: 「진로 특강」")).toBeInTheDocument();
  await user.type(screen.getByLabelText("항목 이름"), "행사명");
  await user.selectOptions(screen.getByLabelText("항목 종류"), "주제");
  await user.click(screen.getByRole("button", { name: "강조 항목으로 지정" }));
  expect(screen.getByText("같은 표현이 2곳 더 있습니다.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "모두 추가" }));
  expect(screen.queryByText(/같은 표현이/)).not.toBeInTheDocument();
  return user;
}

test("후보를 처리하고 주제를 지정한 뒤 검수 완료, 이후 편집하면 검수 완료가 풀림", async () => {
  const user = await prepare15();
  expect(statusTag()).toHaveTextContent("본문 입력됨");
  expect(unitElement("b3").querySelector('[title="가림: [전화번호]"]')).toHaveTextContent("010-1234-5678");
  expect(unitElement("title").querySelector('[title="행사명"]')).toHaveTextContent("진로 특강");

  await user.click(screen.getByRole("button", { name: "검수 완료" }));
  expect(screen.getByRole("alert")).toHaveTextContent("기안 유형을 지정해 주세요.");
  await user.selectOptions(screen.getByLabelText("기안 유형"), "강사 수당 지급 품의");
  await user.click(screen.getByRole("button", { name: "검수 완료" }));
  expect(await screen.findByText("검수를 마쳤습니다.")).toBeInTheDocument();
  expect(statusTag()).toHaveTextContent("검수 완료");
  await vi.waitFor(async () => expect((await stored(N15))?.reviewed).toBe(true));
  expect((await stored(N15))?.typeId).toBe("instructor-fee");

  // 가린 부분 하나를 해제하면 후보로 돌아오고, 그 후보를 무시해도 검수 완료는 풀린 채로 저장된다.
  const marks = section("지정한 항목");
  await user.click(marks.getAllByRole("button", { name: "해제" })[0]);
  expect(statusTag()).toHaveTextContent("본문 입력됨");
  expect(screen.getByText("개인정보 후보 1건")).toBeInTheDocument();
  await user.click(section("후보").getByRole("button", { name: "무시" }));
  expect(screen.getByText("개인정보 후보 0건")).toBeInTheDocument();
  await vi.waitFor(async () => {
    const doc = await stored(N15);
    expect(doc?.reviewed).toBe(false);
    expect(doc?.dismissed).toHaveLength(1);
    expect(doc?.masks).toHaveLength(3);
  });
});

test("다른 문서번호의 본문을 다시 넣으면 두 번 확인하고, 본문의 항목은 지우되 제목의 주제 항목은 남김", async () => {
  const user = await prepare15();
  const before = unitElement("b4").textContent;
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(true).mockReturnValueOnce(false);
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile("가상고등학교-10027"));
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
  expect(confirm).toHaveBeenNthCalledWith(1, `선택한 파일의 문서번호(가상고등학교-10027)가 이 기안의 문서번호(${N15})와 다릅니다. 그래도 넣을까요?`);
  expect(confirm).toHaveBeenNthCalledWith(2, "본문을 바꾸면 본문에 지정한 항목이 모두 지워집니다. 계속할까요?");
  expect(unitElement("b4").textContent).toBe(before);

  confirm.mockReturnValue(true);
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile("가상고등학교-10027"));
  await vi.waitFor(() => expect(unitElement("b4").textContent).toBe("  다. 장소: 대강당"));
  const marks = section("지정한 항목");
  expect(marks.queryByRole("button", { name: "해제" })).not.toBeInTheDocument();
  expect(marks.getByDisplayValue("행사명")).toBeInTheDocument();
  expect(marks.getAllByRole("button", { name: "위치 삭제" })).toHaveLength(2); // 제목의 학년도와 주제
  expect(screen.getByText("개인정보 후보 0건")).toBeInTheDocument();
  await vi.waitFor(async () => {
    const doc = await stored(N15);
    expect(doc?.masks).toEqual([]);
    expect(doc?.fields.find((f) => f.kind === "subject")?.spans).toEqual([{ in: "title", start: 8, end: 13 }]);
  });
});

test("본문 책갈피가 없는 파일은 거절하고, 표는 글자 줄로 바꿀 수 있음", async () => {
  const user = await renderAdmin();
  await openRow(user, "2025학년도 2학기 AI 해커톤 운영 계획");
  expect(section("기안 정보").getByText("기안 유형을 먼저 만들어 주세요.")).toBeInTheDocument();
  expect(section("기안 정보").getByRole("link")).toHaveAttribute("href", "#/admin/types");
  expect(screen.getByText("연계유형: 일반")).toBeInTheDocument();
  expect(screen.getByText("본문이 없습니다. 목록만 있는 기안으로 내보냅니다.")).toBeInTheDocument();

  await user.upload(screen.getByLabelText(BODY_INPUT), noBookmarkOdt());
  expect(await screen.findByRole("alert")).toHaveTextContent(/^이 파일에서 본문 영역을 찾지 못했습니다\./);
  expect(screen.getByText("본문이 없습니다. 목록만 있는 기안으로 내보냅니다.")).toBeInTheDocument();

  const confirm = vi.spyOn(window, "confirm");
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile("가상고등학교-10001"));
  await vi.waitFor(() => expect(document.querySelectorAll("p[data-unit]")).toHaveLength(8));
  expect(confirm).not.toHaveBeenCalled();
  const body = section("본문");
  expect(body.getByRole("table")).toBeInTheDocument();
  expect(body.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["항목", "산출 내역", "금액"]);
  expect(unitElement("b6:3:0")).toHaveAttribute("colspan", "2");

  await user.click(body.getByRole("button", { name: "글자 줄로 바꾸기" }));
  expect(body.queryByRole("table")).not.toBeInTheDocument();
  expect(document.querySelectorAll("p[data-unit]")).toHaveLength(12);
  expect(unitElement("b6").textContent).toBe("항목 산출 내역 금액");
});

test("여러 단위에 걸친 선택은 안내하고, 거절된 지정은 그 문구를 보여 줌", async () => {
  const user = await renderAdmin();
  await openRow(user, "2025학년도 2학기 AI 해커톤 운영 계획");
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile("가상고등학교-10001"));
  await vi.waitFor(() => expect(document.querySelectorAll("p[data-unit]")).toHaveLength(8));
  expect(screen.getByText("본문에서 글자를 선택해 주세요.")).toBeInTheDocument();

  const range = document.createRange();
  range.setStart(unitElement("b3").firstChild as Node, 0);
  range.setEnd(unitElement("b4"), 1);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
  act(() => { document.dispatchEvent(new Event("selectionchange")); });
  expect(screen.getByText("글자 단위 하나(제목, 문단 하나, 표의 칸 하나) 안에서만 선택할 수 있습니다.")).toBeInTheDocument();

  selectText(unitElement("b4"), "장소");
  await user.type(screen.getByLabelText("항목 이름"), "연도");
  await user.selectOptions(screen.getByLabelText("항목 종류"), "학년도");
  await user.click(screen.getByRole("button", { name: "강조 항목으로 지정" }));
  expect(screen.getByRole("alert")).toHaveTextContent("학년도 항목은 연도 숫자 네 자리만 선택해 주세요.");

  await user.selectOptions(screen.getByLabelText("가림 종류"), "주소");
  await user.click(section("본문").getByRole("button", { name: "가리기" }));
  expect(unitElement("b4").querySelector('[title="가림: [주소]"]')).toHaveTextContent("장소");
});

test("불러온 기안은 본문과 가린 부분을 고칠 수 없음", async () => {
  const user = await renderAdmin();
  await importSample(user);
  window.location.hash = "#/admin/doc/d-0001";
  await screen.findByRole("heading", { name: "2025학년도 2학기 AI 해커톤 운영 계획", level: 2 });
  expect(statusTag()).toHaveTextContent("불러온 기안");
  expect(screen.getByText("불러온 기안은 본문과 가린 부분을 고칠 수 없습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "본문 파일 선택" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "가리기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "글자 줄로 바꾸기" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("기안 유형")).toHaveDisplayValue("운영 계획");

  // 항목을 고치면 검수 완료가 풀리고, 목록에서도 다시 검수할 기안(본문 입력됨)으로 보인다.
  const name = section("지정한 항목").getAllByLabelText(/」 항목 이름$/)[0];
  await user.clear(name);
  await user.type(name, "새 이름{enter}");
  expect(statusTag()).toHaveTextContent("본문 입력됨");
  await vi.waitFor(async () => expect((await loadAdmin()).docs.find((d) => d.id === "d-0001")?.reviewed).toBe(false));
  window.location.hash = "#/admin";
  const others = await screen.findByRole("table", { name: "목록에 없는 기안" });
  const row = within(others).getByRole("link", { name: "2025학년도 2학기 AI 해커톤 운영 계획" }).closest("tr") as HTMLElement;
  expect(within(row).getByText("본문 입력됨")).toBeInTheDocument();
  expect(within(others).getAllByText("불러온 기안")).toHaveLength(35);
});

test("본문을 바꾸면 이전 선택은 버려지고, 그 위치를 가릴 수 없음", async () => {
  const user = await renderAdmin();
  await openRow(user, "2025학년도 2학기 AI 해커톤 운영 계획");
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile("가상고등학교-10001"));
  await vi.waitFor(() => expect(document.querySelectorAll("p[data-unit]")).toHaveLength(8));
  selectText(unitElement("b5"), "소요 예산");
  expect(screen.getByText("선택한 글자: 「소요 예산」")).toBeInTheDocument();

  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.upload(screen.getByLabelText(BODY_INPUT), bodyFile(N15));
  await vi.waitFor(() => expect(unitElement("b5").textContent).toBe("  라. 지급액: 230,000원"));
  expect(screen.getByText("본문에서 글자를 선택해 주세요.")).toBeInTheDocument();
  const mask = section("본문").getByRole("button", { name: "가리기" });
  expect(mask).toBeDisabled();
  await user.click(mask);
  expect(document.querySelector('[title^="가림:"]')).toBeNull();
  await vi.waitFor(async () => expect((await loadAdmin()).docs.find((d) => d.docNumber === "가상고등학교-10001")?.masks).toEqual([]));
});

test("없는 기안", async () => {
  await renderAdmin();
  window.location.hash = "#/admin/doc/d-9999";
  expect(await screen.findByText("기안을 찾을 수 없습니다.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "목록으로" })).toHaveAttribute("href", "#/admin");
});

test("목록의 기안자·결재권자 이름도 개인정보 후보(이름)로 보이지만 이름 목록에는 넣지 않음", async () => {
  const number = "가상고등학교-90001";
  const title = "2026학년도 협조 요청";
  const values: Record<string, string> = { 문서번호: number, 결재유형: "생산", 제목: title, "기안(접수)자": "정가상", 결재권자: " 최가상 ", 등록일자: "2026-03-02" };
  const csv = `${REGISTER_COLUMNS.join(",")}\n${REGISTER_COLUMNS.map((c) => values[c] ?? "").join(",")}\n`;
  const odt = buildOdt({ title, docNumber: number, body: [{ type: "p", text: "협조는 최가상 선생님과 정가상 선생님께 요청합니다." }] });
  const user = await renderAdmin();
  await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), new File([csv], "register.csv", { type: "text/csv" }));
  await screen.findByText("기안 1건을 목록에 추가했습니다.");
  await user.click(screen.getByRole("button", { name: title }));
  await screen.findByRole("heading", { name: title, level: 2 });
  await user.upload(screen.getByLabelText(BODY_INPUT), new File([odt as BlobPart], `(${number} (본문)) 협조.odt`));

  expect(await screen.findByText("개인정보 후보 2건")).toBeInTheDocument();
  const found = section("후보");
  expect(found.getByText("이름: 최가상")).toBeInTheDocument();
  expect(found.getByText("이름: 정가상")).toBeInTheDocument();
  expect((await loadAdmin()).settings.names).toEqual([]);
});

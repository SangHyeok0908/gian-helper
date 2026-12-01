// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maskContent } from "../../core/admin/exportDoc";
import { templateFromDocument } from "../../core/admin/template";
import { rawFee, ok, p, work } from "../../core/admin/testHelpers";
import type { AdminSettings, RegisterRow, WorkDoc } from "../../core/admin/types";
import { addMask, candidateKey, candidates, dismiss } from "../../core/admin/workDoc";
import { encodeVector, parseDataFile } from "../../core/dataFile";
import type { DataFile, DocType } from "../../core/types";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import { defaultAdminSettings, loadAdmin, putDoc, putDocTypes, putRows, putSettings } from "../../storage/adminDb";
import { useHashRoute } from "../useHashRoute";
import { AdminApp } from "./AdminApp";
import { ExportScreen } from "./ExportScreen";
import { AdminContext, useAdminStore, type AdminStore } from "./useAdminStore";
import sampleJson from "../../../fixtures/dist/gian-sample-2026-11.json";

const sample = sampleJson as unknown as DataFile;
const EXPORT = "데이터 파일 내보내기";
const NAMES = ["김가상", "이가상"];
const CLEAR_CONFIRM = "작업 내용을 모두 삭제합니다. 가려지지 않은 원문, 이름 목록, 목록, 기본 서식이 이 PC에서 지워지며 되돌릴 수 없습니다.";
const DONE = "데이터 파일을 내려받았습니다. 원문이 이 PC에 남아 있으므로, 데이터 파일을 교내 공유 드라이브에 올린 뒤 작업 내용을 삭제해 주세요.";
const MODEL_FAILED = "검색 모델을 내려받지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.";

const unitVector = () => new Float32Array(384).fill(1 / Math.sqrt(384));

/** Starts idle; `load` moves it to loading 40% and `finishLoad` (or `failLoad`) settles it. `embedPassages` waits for `releaseEmbed`. */
function fakeEmbedder(opts: { autoReady?: boolean } = {}) {
  let state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  const listeners = new Set<(s: EmbedderState) => void>();
  const set = (s: EmbedderState) => {
    state = s;
    listeners.forEach((fn) => fn(state));
  };
  let release: () => void = () => undefined;
  let gate = Promise.resolve();
  const embedder = {
    getState: () => state,
    subscribe: (fn: (s: EmbedderState) => void) => {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    load: vi.fn(() => {
      set({ status: "loading", loaded: 40, total: 100 });
      if (opts.autoReady) set({ status: "ready", loaded: 100, total: 100 });
    }),
    embedQuery: vi.fn(),
    embedPassages: vi.fn(async (docs: unknown[], onProgress?: (done: number, total: number) => void) => {
      await gate;
      onProgress?.(docs.length, docs.length);
      return docs.map(() => unitVector());
    }),
  } satisfies EmbedderClient;
  return {
    embedder,
    finishLoad: () => act(() => set({ status: "ready", loaded: 100, total: 100 })),
    failLoad: () => act(() => set({ ...state, status: "failed" })),
    holdEmbed: () => { gate = new Promise((r) => { release = r; }); },
    releaseEmbed: () => act(() => release()),
  };
}

function Harness({ embedder, download }: { embedder: EmbedderClient; download: (name: string, text: string) => void }) {
  const route = useHashRoute();
  return route.screen === "admin" ? <AdminApp page={route} embedder={embedder} download={download} /> : null;
}

const docType: DocType = { id: "type-01", name: "강사 수당", template: { title: "", body: [], fields: [] } };
const settings = (patch: Partial<AdminSettings> = {}): AdminSettings => ({ ...defaultAdminSettings(), names: NAMES, ...patch });

/**
 * 강사 수당 원문에 「담당: 이가상, 문의 010-9999-0000」 줄을 더한 기안. 탐지된 개인정보는 모두 가리되,
 * 010-9999-0000은 검수 때 무시했다.
 */
function reviewedFee(): WorkDoc {
  let d: WorkDoc = { ...work({ ...rawFee, body: [...rawFee.body!, p("담당: 이가상, 문의 010-9999-0000")] }), id: "d-0001", docNumber: "가상고등학교-10015" };
  for (const c of candidates(d, NAMES).pii) {
    d = c.text === "010-9999-0000" ? dismiss(d, candidateKey(c)) : ok(addMask(d, c.loc, c.category));
  }
  return { ...d, typeId: docType.id, reviewed: true };
}

/** reviewedFee with 010-9999-0000 masked too, so the recheck finds nothing. */
function cleanFee(id: string): WorkDoc {
  const d = { ...reviewedFee(), id, dismissed: [] };
  const phone = candidates(d, NAMES).pii.find((c) => c.text === "010-9999-0000")!;
  return { ...ok(addMask(d, phone.loc, "phone")), reviewed: true };
}

function importedDocs(): WorkDoc[] {
  return sample.documents.map((d) => ({
    id: d.id, origin: "imported", docNumber: d.docNumber, producedOn: d.producedOn, schoolYear: d.schoolYear, department: d.department,
    typeId: d.typeId, title: d.title, body: d.body, fields: d.fields, masks: d.masks ?? [], dismissed: [], piiCleared: [], reviewed: true, vector: d.vector,
  }));
}

type User = ReturnType<typeof userEvent.setup>;
const goto = (user: User, name: string) => user.click(within(screen.getByRole("navigation")).getByRole("link", { name }));
const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);
const exportButton = () => screen.getByRole("button", { name: EXPORT });

async function open(embedder: EmbedderClient, download = vi.fn()) {
  window.location.hash = "#/admin/export";
  const user = userEvent.setup();
  render(<Harness embedder={embedder} download={download} />);
  await screen.findByRole("button", { name: EXPORT });
  return { user, download };
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("학교 정보와 개인정보 재검사를 통과해야 내보내고, 파일에는 가린 글자만 들어감", async () => {
  await putDocTypes([docType]);
  await putDoc(reviewedFee());
  await putSettings(settings());
  const fake = fakeEmbedder();
  fake.holdEmbed();
  const { user, download } = await open(fake.embedder);

  expect(exportButton()).toBeDisabled(); // 학교 이름 없음
  expect(section("데이터 파일 정보").getByText("작업 설정에서 학교 이름과 데이터 버전을 입력해 주세요.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "작업 설정에서 학교 이름과 데이터 버전을 입력해 주세요." })).toHaveAttribute("href", "#/admin/settings");
  expect(screen.getByText("내보낼 기안 1건")).toBeInTheDocument();

  await goto(user, "작업 설정");
  await user.type(screen.getByLabelText("학교 이름"), "가상고등학교");
  await user.type(screen.getByLabelText("데이터 버전"), "2026-11");
  await user.click(section("데이터 파일 정보").getByRole("button", { name: "저장" }));
  await screen.findByText("저장했습니다.");
  await goto(user, "내보내기");

  expect(await screen.findByText("가상고등학교 · 2026년 11월 버전")).toBeInTheDocument();
  // 가린 뒤 본문에 무시했던 010-9999-0000이 남아 있어 막힌다
  expect(exportButton()).toBeDisabled();
  const recheck = section("개인정보 재검사");
  expect(recheck.getByText("가려진 뒤의 본문에 개인정보로 보이는 글자가 1건 남아 있습니다. 건별로 확인해 주세요.")).toBeInTheDocument();
  expect(recheck.getByText(/「.*」 전화번호: 010-9999-0000/)).toBeInTheDocument();
  expect(recheck.getByRole("link", { name: "검수 화면으로" })).toHaveAttribute("href", "#/admin/doc/d-0001");
  await user.click(recheck.getByRole("button", { name: "개인정보 아님" }));
  await waitFor(() => expect(exportButton()).toBeEnabled());
  expect(screen.queryByRole("heading", { name: "개인정보 재검사" })).not.toBeInTheDocument();
  const saved = (await loadAdmin()).docs[0];
  expect(saved.piiCleared).toHaveLength(1);
  expect(saved.piiCleared[0]).toMatch(/010-9999-0000$/);
  expect(saved.reviewed).toBe(true);

  await user.click(exportButton());
  expect(fake.embedder.load).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("검색 모델을 내려받는 중 40%")).toBeInTheDocument();
  fake.finishLoad();
  expect(await screen.findByText("벡터 계산 중 0/1")).toBeInTheDocument();
  fake.releaseEmbed();
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));

  const [name, text] = download.mock.calls[0] as [string, string];
  expect(name).toBe("gian-data-2026-11.json");
  expect(text.endsWith("}\n")).toBe(true);
  const parsed = parseDataFile(JSON.parse(text));
  expect(parsed.ok).toBe(true);
  expect(parsed.ok && parsed.data.school).toBe("가상고등학교");
  expect(parsed.ok && parsed.data.documents.map((d) => d.vector)).toEqual([encodeVector(unitVector())]);
  expect(text).not.toContain("이가상"); // 기안(접수)자 이름이 없다
  expect(text).not.toContain("김가상");
  expect(text).not.toContain("010-1234-5678"); // 원문의 개인정보가 없다
  expect(text).toContain("010-9999-0000"); // 개인정보 아님으로 확인한 글자는 남는다
  expect(fake.embedder.embedPassages).toHaveBeenCalledWith([expect.objectContaining({ body: expect.any(Array) })], expect.any(Function));
  const sent = JSON.stringify(fake.embedder.embedPassages.mock.calls[0][0]);
  expect(sent).not.toContain("010-1234-5678"); // 벡터도 가린 글자로 계산한다
  expect(sent).not.toContain("이가상");

  expect(await screen.findByText(DONE)).toBeInTheDocument();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(screen.getByRole("button", { name: "작업 내용 모두 삭제" }));
  expect(confirm).toHaveBeenCalledWith(CLEAR_CONFIRM);
  await screen.findByText("작업 내용을 모두 삭제했습니다.");
  const after = await loadAdmin();
  expect(after.docs).toEqual([]);
  expect(after.settings.names).toEqual([]);
});

test("기본 서식에 남은 개인정보도 내보내기 직전에 다시 검사해 막고, 서식에서 고치면 풀림", async () => {
  // 010-9999-0000을 무시한 채 검수한 기안으로 서식을 만든 뒤, 기안에서만 그 번호를 가렸다.
  const masked = maskContent(reviewedFee());
  if (!masked.ok) throw new Error(masked.messages.join());
  await putDocTypes([{ ...docType, template: templateFromDocument(masked.content) }]);
  await putDoc(cleanFee("d-0001"));
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  const fake = fakeEmbedder({ autoReady: true });
  const { user, download } = await open(fake.embedder);

  expect(exportButton()).toBeDisabled();
  const recheck = section("개인정보 재검사");
  expect(recheck.getByText("기본 서식에 개인정보로 보이는 글자가 1건 남아 있습니다. 서식에서 고쳐 주세요.")).toBeInTheDocument();
  expect(recheck.queryByText(/가려진 뒤의 본문에/)).not.toBeInTheDocument();
  expect(recheck.getByText("기본 서식 「강사 수당」 전화번호: 010-9999-0000")).toBeInTheDocument();
  expect(recheck.queryByRole("button", { name: "개인정보 아님" })).not.toBeInTheDocument();
  const link = recheck.getByRole("link", { name: "서식 화면으로" });
  expect(link).toHaveAttribute("href", "#/admin/types/type-01");

  await user.click(link);
  const units = section("글자 고치기 목록");
  const row = (await units.findByText(/010-9999-0000/)).closest("li") as HTMLElement;
  await user.click(within(row).getByRole("button", { name: "글자 고치기" }));
  const box = within(row).getByRole("textbox");
  await user.clear(box);
  await user.type(box, "담당: ○○○, 문의 교무실");
  await user.click(within(row).getByRole("button", { name: "적용" }));
  await user.click(screen.getByRole("button", { name: "저장" }));
  await screen.findByText("서식을 저장했습니다.");

  await goto(user, "내보내기");
  await waitFor(() => expect(exportButton()).toBeEnabled());
  expect(screen.queryByRole("heading", { name: "개인정보 재검사" })).not.toBeInTheDocument();
  await user.click(exportButton());
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(download.mock.calls[0][1]).not.toContain("010-9999-0000");
});

test("목록의 결재권자 이름이 기본 서식에 남아 있어도 막음", async () => {
  await putDocTypes([{ ...docType, template: { title: "강사 수당 지급 품의", body: [p("결재: 최가상")], fields: [] } }]);
  await putDoc(cleanFee("d-0001"));
  await putRows([{ docNumber: "가상고등학교-10015", title: "t", producedOn: "2024-05-20", schoolYear: 2024, selected: false, order: 0,
    cols: { 결재권자: "최가상", "기안(접수)자": "" } as RegisterRow["cols"] }]);
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  await open(fakeEmbedder().embedder);
  expect(exportButton()).toBeDisabled();
  expect(section("개인정보 재검사").getByText("기본 서식 「강사 수당」 이름: 최가상")).toBeInTheDocument();
});

test("불러온 기안만 있으면 모델 없이 기존 vector를 그대로 씀", async () => {
  await putDocTypes(sample.docTypes);
  for (const d of importedDocs()) await putDoc(d);
  await putSettings(settings({ school: sample.school, dataVersion: sample.dataVersion, importedEmbedding: sample.embedding }));
  const fake = fakeEmbedder();
  const { user, download } = await open(fake.embedder);

  expect(screen.getByText(`내보낼 기안 ${sample.documents.length}건`)).toBeInTheDocument();
  await user.click(exportButton());
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(fake.embedder.load).not.toHaveBeenCalled();
  expect(fake.embedder.embedPassages).not.toHaveBeenCalled();
  const parsed = parseDataFile(JSON.parse(download.mock.calls[0][1] as string));
  expect(parsed.ok && parsed.data.documents.map((d) => [d.id, d.vector])).toEqual(sample.documents.map((d) => [d.id, d.vector]));
});

test("불러온 파일의 임베딩 정보가 다르면 vector를 다시 계산함", async () => {
  await putDocTypes(sample.docTypes);
  for (const d of importedDocs().slice(0, 2)) await putDoc(d);
  await putSettings(settings({ school: sample.school, dataVersion: sample.dataVersion, importedEmbedding: { ...sample.embedding, model: "다른 모델" } }));
  const fake = fakeEmbedder({ autoReady: true });
  const { user, download } = await open(fake.embedder);

  await user.click(exportButton());
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(fake.embedder.embedPassages).toHaveBeenCalledTimes(1);
  expect(fake.embedder.embedPassages.mock.calls[0][0]).toHaveLength(2);
  const parsed = parseDataFile(JSON.parse(download.mock.calls[0][1] as string));
  expect(parsed.ok && parsed.data.documents.every((d) => d.vector === encodeVector(unitVector()))).toBe(true);
});

test("유형이 없거나, 검수 대기·문서별 오류가 있으면 알려 주고 막음", async () => {
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  await putDoc({ ...reviewedFee(), id: "d-0002", typeId: "없는유형" });
  await putDoc({ ...reviewedFee(), id: "d-0003", reviewed: false });
  const fake = fakeEmbedder();
  await open(fake.embedder);

  expect(screen.getByText("기안 유형을 하나 이상 만들어 주세요.")).toBeInTheDocument();
  expect(screen.getByText("내보낼 기안 1건")).toBeInTheDocument();
  expect(screen.getByText("검수 대기 1건은 내보내지 않습니다.")).toBeInTheDocument();
  const errors = section("문서별 오류");
  expect(errors.getByText(`「${rawFee.title}」의 기안 유형을 지정해 주세요.`)).toBeInTheDocument();
  expect(errors.getByRole("link", { name: "검수 화면으로" })).toHaveAttribute("href", "#/admin/doc/d-0002");
  expect(exportButton()).toBeDisabled();
});

test("검수 완료한 기안이 없으면 막음", async () => {
  await putDocTypes([docType]);
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  await open(fakeEmbedder().embedder);
  expect(screen.getByText("내보낼 기안 0건")).toBeInTheDocument();
  expect(screen.queryByText(/검수 대기/)).not.toBeInTheDocument();
  expect(exportButton()).toBeDisabled();
});

test("모델을 내려받지 못하면 알리고, 다시 시도로 이어서 내보냄", async () => {
  await putDocTypes([docType]);
  await putDoc({ ...reviewedFee(), dismissed: [], piiCleared: [] });
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  // 무시했던 번호까지 가린 기안으로 만든다
  const d = (await loadAdmin()).docs[0];
  const phone = candidates(d, NAMES).pii.find((c) => c.text === "010-9999-0000")!;
  await putDoc(ok(addMask(d, phone.loc, "phone")));
  const fake = fakeEmbedder();
  const { user, download } = await open(fake.embedder);

  await user.click(exportButton());
  fake.failLoad();
  expect(await screen.findByText(MODEL_FAILED)).toBeInTheDocument();
  expect(download).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(fake.embedder.load).toHaveBeenCalledTimes(2);
  fake.finishLoad();
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(screen.queryByText(MODEL_FAILED)).not.toBeInTheDocument();
  expect(download.mock.calls[0][1]).not.toContain("010-9999-0000");
});

test("조립한 파일이 검증을 통과하지 못하면 그 문구를 보이고 내려받지 않음", async () => {
  await putDocTypes(sample.docTypes);
  const [first] = importedDocs();
  await putDoc({ ...first, vector: encodeVector(new Float32Array(10)) });
  await putSettings(settings({ school: sample.school, dataVersion: sample.dataVersion, importedEmbedding: sample.embedding }));
  const { user, download } = await open(fakeEmbedder().embedder);

  await user.click(exportButton());
  expect(await screen.findByText(`「${first.title}」의 검색용 벡터가 올바르지 않거나 길이가 384와 다릅니다.`)).toBeInTheDocument();
  expect(download).not.toHaveBeenCalled();
});

test("모델을 내려받는 동안 화면을 떠나면 내려받지 않음", async () => {
  await putDocTypes([docType]);
  await putDoc(cleanFee("d-0001"));
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  const fake = fakeEmbedder();
  const { user, download } = await open(fake.embedder);

  await user.click(exportButton());
  expect(await screen.findByText("검색 모델을 내려받는 중 40%")).toBeInTheDocument();
  await goto(user, "목록");
  await screen.findByRole("button", { name: "문서등록대장 CSV 불러오기" });
  fake.finishLoad();
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(fake.embedder.embedPassages).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
});

/** The export screen on its own, with the store handed to the test so it can change a doc mid-export. */
function StoreHarness({ embedder, download, onStore }: { embedder: EmbedderClient; download: (name: string, text: string) => void; onStore: (s: AdminStore) => void }) {
  const store = useAdminStore();
  onStore(store);
  return <AdminContext.Provider value={store}>{store.status === "ready" && <ExportScreen embedder={embedder} download={download} />}</AdminContext.Provider>;
}

test("모델을 기다리는 동안 내보낼 기안이 바뀌면 내려받지 않고 다시 누를 수 있게 됨", async () => {
  await putDocTypes([docType]);
  await putDoc(cleanFee("d-0001"));
  await putDoc(cleanFee("d-0002"));
  await putSettings(settings({ school: "가상고등학교", dataVersion: "2026-11" }));
  const fake = fakeEmbedder();
  const download = vi.fn();
  let store: AdminStore | null = null;
  const user = userEvent.setup();
  render(<StoreHarness embedder={fake.embedder} download={download} onStore={(s) => { store = s; }} />);
  await screen.findByText("내보낼 기안 2건");

  await user.click(exportButton());
  expect(await screen.findByText("검색 모델을 내려받는 중 40%")).toBeInTheDocument();
  const target = store!.snapshot.docs.find((d) => d.id === "d-0002")!;
  await act(() => store!.saveDoc(target)); // 검수 완료가 풀린다
  expect(screen.getByText("내보낼 기안 1건")).toBeInTheDocument();
  fake.finishLoad();
  await waitFor(() => expect(exportButton()).toBeEnabled());
  expect(screen.getByRole("alert")).toHaveTextContent("내보내는 동안 기안이나 설정이 바뀌어 멈췄습니다. 다시 내보내 주세요.");
  expect(screen.queryByText(/벡터 계산 중/)).not.toBeInTheDocument();
  expect(fake.embedder.embedPassages).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();

  await user.click(exportButton()); // 다시 누르면 바뀐 내용으로 내보낸다
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  const parsed = parseDataFile(JSON.parse(download.mock.calls[0][1] as string));
  expect(parsed.ok && parsed.data.documents.map((d) => d.id)).toEqual(["d-0001"]);
});

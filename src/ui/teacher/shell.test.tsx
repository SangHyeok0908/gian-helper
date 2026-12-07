// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../App";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import type { GeneratorClient } from "../../ml/generatorClient";
import { appendUsage } from "../../storage/teacherDb";
import sampleFile from "../../../fixtures/dist/gian-sample-2026-11.json";

function fakeEmbedder(initial: Partial<EmbedderState> = {}) {
  let state: EmbedderState = { status: "idle", loaded: 0, total: 0, ...initial };
  const listeners = new Set<(s: EmbedderState) => void>();
  const client: EmbedderClient & { set(s: Partial<EmbedderState>): void } = {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    load: vi.fn(),
    embedQuery: vi.fn(),
    embedPassages: vi.fn(),
    set(s) {
      state = { ...state, ...s };
      listeners.forEach((fn) => fn(state));
    },
  };
  return client;
}

const jsonFile = (obj: unknown) =>
  new File([JSON.stringify(obj)], "data.json", { type: "application/json" });
const VERSION_TAG = "2026년 11월 버전 · 기안 36건";

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function loadSample(embedder = fakeEmbedder()) {
  const user = userEvent.setup();
  render(<App embedder={embedder} />);
  await screen.findByRole("button", { name: "데이터 파일 선택" });
  await user.upload(screen.getByLabelText("데이터 파일 선택 입력"), jsonFile(sampleFile));
  await screen.findByText(VERSION_TAG);
  return { user, embedder };
}

test("저장된 데이터가 없으면 데이터 파일 선택 화면", async () => {
  render(<App embedder={fakeEmbedder()} />);
  expect(await screen.findByRole("button", { name: "데이터 파일 선택" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "기안 작성 도우미" })).toBeInTheDocument();
});

test("유효한 파일을 선택하면 버전·건수·학교 이름을 표시하고 모델 내려받기를 시작", async () => {
  const { embedder } = await loadSample();
  expect(screen.getByText("가상고등학교")).toBeInTheDocument();
  expect(embedder.load).toHaveBeenCalledTimes(1);
});

test("깨진 파일은 기존 데이터를 유지하고 이유를 표시", async () => {
  const { user } = await loadSample();
  await user.upload(screen.getByLabelText("데이터 파일 교체 입력"), new File(["{ 깨진"], "x.json"));
  expect(await screen.findByRole("alert")).toHaveTextContent("데이터 파일을 읽을 수 없습니다");
  expect(screen.getByText(VERSION_TAG)).toBeInTheDocument();
});

test("formatVersion 2 파일은 새로 고침 안내를 표시하고 기존 데이터를 유지", async () => {
  const { user } = await loadSample();
  await user.upload(
    screen.getByLabelText("데이터 파일 교체 입력"),
    jsonFile({ ...sampleFile, formatVersion: 2 }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "웹페이지를 새로 고친 뒤 다시 시도해 주세요",
  );
  expect(screen.getByText(VERSION_TAG)).toBeInTheDocument();
});

test("embedding.model이 다른 파일은 교체 안내를 표시하고 모델을 내려받지 않음", async () => {
  const embedder = fakeEmbedder();
  const user = userEvent.setup();
  render(<App embedder={embedder} />);
  await screen.findByRole("button", { name: "데이터 파일 선택" });
  const other = { ...sampleFile, embedding: { ...sampleFile.embedding, model: "other/model" } };
  await user.upload(screen.getByLabelText("데이터 파일 선택 입력"), jsonFile(other));
  expect(await screen.findByText(/데이터 파일을 새 버전으로 교체해 주세요/)).toBeInTheDocument();
  expect(embedder.load).not.toHaveBeenCalled();
});

test("IndexedDB를 열 수 없으면 저장 불가 안내를 표시", async () => {
  vi.spyOn(indexedDB, "open").mockImplementation(() => {
    throw new Error("blocked");
  });
  render(<App embedder={fakeEmbedder()} />);
  expect(
    await screen.findByText(
      "이 브라우저에서는 데이터를 저장할 수 없습니다. 일반 창에서 다시 열어 주세요.",
    ),
  ).toBeInTheDocument();
});

test("설정 화면에서 사용 기록을 JSON 파일로 내려받음", async () => {
  const { user } = await loadSample();
  await appendUsage({
    type: "search",
    at: "2026-11-27T00:00:00.000Z",
    mode: "keyword",
    resultCount: 0,
    topLevel: "none",
  });
  window.location.hash = "#/settings";
  const create = vi.fn(() => "blob:usage");
  const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await user.click(await screen.findByRole("button", { name: "사용 기록 내보내기" }));
  await waitFor(() => expect(create).toHaveBeenCalled());
  const blob = (create.mock.calls[0] as unknown as [Blob])[0];
  expect(JSON.parse(await blob.text())).toHaveLength(1);
  expect(click).toHaveBeenCalled();
  expect(revoke).toHaveBeenCalledWith("blob:usage");
});

test("설정 화면은 모델 상태를 보여 주고 실패하면 다시 시도할 수 있음", async () => {
  const embedder = fakeEmbedder({ status: "loading", loaded: 40, total: 100 });
  const { user } = await loadSample(embedder);
  window.location.hash = "#/settings";
  expect(await screen.findByText("의미 검색 모델 내려받는 중 40%")).toBeInTheDocument();
  embedder.set({ status: "ready" });
  expect(await screen.findByText("의미 검색 모델 준비됨")).toBeInTheDocument();
  embedder.set({ status: "failed" });
  expect(await screen.findByText("의미 검색 모델을 내려받지 못했습니다")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(embedder.load).toHaveBeenCalled();
  expect(
    within(screen.getByRole("main")).getByRole("link", { name: "기안 작성 화면으로" }),
  ).toHaveAttribute("href", "#/");
});

test("설정 화면에 다녀와도 작성 중인 내용이 남고, 숨은 화면은 보조 기술에도 보이지 않는다", async () => {
  const { user } = await loadSample();
  await user.type(screen.getByRole("textbox", { name: "검색어" }), "AI 해커톤 운영 계획{Enter}");
  expect(await screen.findAllByTestId("result-item")).not.toHaveLength(0);

  window.location.hash = "#/settings";
  expect(await screen.findByRole("link", { name: "기안 작성 화면으로" })).toBeInTheDocument();
  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.queryByRole("textbox", { name: "검색어" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: /어떤 기안을 작성하시나요/ }),
  ).not.toBeInTheDocument();

  window.location.hash = "#/";
  expect(await screen.findByRole("textbox", { name: "검색어" })).toHaveValue("AI 해커톤 운영 계획");
  expect(screen.getAllByTestId("result-item")).not.toHaveLength(0);
  expect(screen.getAllByRole("main")).toHaveLength(1);
});

test("데이터 파일을 교체하면 작성 중인 내용이 새로 시작된다", async () => {
  const { user } = await loadSample();
  await user.type(screen.getByRole("textbox", { name: "검색어" }), "AI 해커톤 운영 계획{Enter}");
  await screen.findAllByTestId("result-item");
  await new Promise((r) => setTimeout(r, 5)); // loadedAt has millisecond resolution
  await user.upload(screen.getByLabelText("데이터 파일 교체 입력"), jsonFile(sampleFile));
  await waitFor(() => expect(screen.getByRole("textbox", { name: "검색어" })).toHaveValue(""));
  expect(screen.queryAllByTestId("result-item")).toHaveLength(0);
});

test("사용 기록을 내보내지 못하면 알린다", async () => {
  const { user } = await loadSample();
  window.location.hash = "#/settings";
  Object.assign(URL, {
    createObjectURL: vi.fn(() => {
      throw new Error("blocked");
    }),
    revokeObjectURL: vi.fn(),
  });
  await user.click(await screen.findByRole("button", { name: "사용 기록 내보내기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("사용 기록을 내보내지 못했습니다.");
});

test("의미 검색 모델을 내려받는 동안 검색 전에도 진행률을 보여 준다", async () => {
  const embedder = fakeEmbedder({ status: "loading", loaded: 40, total: 100 });
  const { user } = await loadSample(embedder);
  expect(screen.getByText("의미 검색 준비 중 (40%)")).toBeInTheDocument();
  embedder.set({ loaded: 75 });
  expect(await screen.findByText("의미 검색 준비 중 (75%)")).toBeInTheDocument();
  await user.type(screen.getByRole("textbox", { name: "검색어" }), "AI 해커톤 운영 계획{Enter}");
  await screen.findAllByTestId("result-item");
  expect(screen.getByText("키워드 검색 사용 중 · 의미 검색 준비 중 (75%)")).toBeInTheDocument();
  embedder.set({ status: "ready" });
  await waitFor(() => expect(screen.queryByText(/의미 검색 준비 중/)).not.toBeInTheDocument());
});

function fakeGenerator(): GeneratorClient {
  const idle = { status: "idle", progress: 0, text: "" } as const; // stable snapshot for useSyncExternalStore
  return {
    modelId: "gemma3-1b-it-q4f16_1-MLC",
    getState: () => idle,
    subscribe: () => () => {},
    isCached: vi.fn(async () => false),
    load: vi.fn(),
    measureSpeed: vi.fn(),
    proposeEdits: vi.fn(),
    interrupt: vi.fn(),
    unload: vi.fn(),
  };
}

test("WebGPU가 없는 PC에서는 작성 화면에 초안 보조 모델 안내가 없다", async () => {
  const user = userEvent.setup();
  render(<App embedder={fakeEmbedder()} generator={fakeGenerator()} />);
  await screen.findByRole("button", { name: "데이터 파일 선택" });
  await user.upload(screen.getByLabelText("데이터 파일 선택 입력"), jsonFile(sampleFile));
  await screen.findByText(VERSION_TAG);
  await new Promise((r) => setTimeout(r, 50));
  expect("gpu" in navigator).toBe(false);
  expect(screen.queryByText(/초안 보조 모델/)).not.toBeInTheDocument();
});

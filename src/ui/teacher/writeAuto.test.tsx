// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseDataFile } from "../../core/dataFile";
import type { ChatMessages } from "../../core/prompt";
import type { UsageEvent } from "../../core/usage";
import type { EmbedderClient } from "../../ml/embedderClient";
import type { GeneratorClient, GeneratorState } from "../../ml/generatorClient";
import { appendUsage } from "../../storage/teacherDb";
import sampleFile from "../../../fixtures/dist/gian-sample-2026-11.json";
import type { AppData } from "./useDataFile";
import type { GeneratorView } from "./useGenerator";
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

const propose = vi.fn<(messages: ChatMessages) => Promise<string>>();
const interrupt = vi.fn<() => void>();
const client: GeneratorClient = {
  modelId: "test-model",
  getState: () => ({ status: "ready", progress: 1, text: "" }),
  subscribe: () => () => undefined,
  isCached: () => Promise.resolve(true),
  load: () => undefined,
  measureSpeed: () => Promise.resolve(20),
  proposeEdits: (m) => propose(m),
  interrupt: () => interrupt(),
  unload: () => Promise.resolve(),
};

function fakeGenerator(
  over: Partial<GeneratorView> = {},
  engine: GeneratorState["status"] = "ready",
): GeneratorView {
  return {
    capability: { status: "ready", modelId: "test-model", checkedAt: "" },
    engine: { status: engine, progress: engine === "ready" ? 1 : 0, text: "" },
    autoReplace: true,
    offerPending: false,
    client,
    recheck: vi.fn(),
    download: vi.fn(),
    setAutoReplace: vi.fn(),
    dismissOffer: vi.fn(),
    ...over,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const edits = (...pairs: [string, string][]) =>
  JSON.stringify({ edits: pairs.map(([find, replace]) => ({ find, replace })) });

const user = userEvent.setup();
/** null renders the screen without a generator, as part 1 did. */
const renderWrite = (generator: GeneratorView | null = fakeGenerator()) =>
  render(
    <WriteScreen
      data={sample}
      embedder={failedEmbedder}
      generator={generator ?? undefined}
      now={() => new Date(2026, 10, 25)}
    />,
  );
const card = (title: string) => screen.getByText(title).closest("section") as HTMLElement;
const changeCard = () => card("이번에 바뀌는 내용");
const draftCard = () => card("초안");
const usage = (): UsageEvent[] => vi.mocked(appendUsage).mock.calls.map((c) => c[0]);
const drafts = () => usage().filter((u) => u.type === "draft");
const autoTexts = () =>
  within(draftCard())
    .queryAllByTestId("highlight-auto")
    .map((e) => e.textContent);
const autoList = () => screen.queryByRole("list", { name: "자동으로 바꾼 표현" });
const makeDraft = () => user.click(screen.getByRole("button", { name: "초안 만들기" }));

async function searchAndSelectHackathon(generator?: GeneratorView | null) {
  renderWrite(generator);
  await user.type(screen.getByRole("textbox", { name: "검색어" }), "AI 해커톤 운영 계획{Enter}");
  await screen.findAllByTestId("result-item");
}
async function setTopic(value: string) {
  const box = within(changeCard()).getByRole("textbox", { name: "행사명" });
  await user.clear(box);
  await user.type(box, value);
}
async function draftWithNewTopic(generator?: GeneratorView | null) {
  await searchAndSelectHackathon(generator);
  await setTopic("코딩 캠프");
  await makeDraft();
}

beforeEach(() => {
  vi.mocked(appendUsage).mockClear();
  propose.mockReset();
  interrupt.mockReset();
});
afterEach(cleanup);

it("주제를 바꿔 초안을 만들면 교체를 적용하고 표지를 바꾼다", async () => {
  propose.mockResolvedValue(edits(["AI 융합교실", "컴퓨터실"]));
  await draftWithNewTopic();
  expect(await within(draftCard()).findByText("이 PC에서 자동 생성")).toBeInTheDocument();
  expect(within(draftCard()).getByText("이 PC에서 자동 생성").className).toMatch(/success/);
  expect(within(draftCard()).queryByText("치환 초안")).not.toBeInTheDocument();
  expect(autoTexts()).toEqual(["컴퓨터실"]);
  expect(
    within(draftCard()).getByRole("button", { name: /다\. 장소:\s*컴퓨터실/ }),
  ).toBeInTheDocument();
  expect(
    within(autoList()!)
      .getAllByRole("listitem")
      .map((li) => li.firstChild?.textContent),
  ).toEqual(["AI 융합교실 → 컴퓨터실"]);
  expect(propose).toHaveBeenCalledTimes(1);
  expect(propose.mock.calls[0][0].user).toContain("과거 주제: AI 해커톤\n새 주제: 코딩 캠프");
  expect(propose.mock.calls[0][0].user).toContain("작성하려는 기안: AI 해커톤 운영 계획");
  expect(drafts()).toEqual([
    expect.objectContaining({ docId: "d-0001", autoApplied: 1, autoDiscarded: 0 }),
  ]);
});

it("실행 중에는 상태 줄과 [중지]를 보이고 치환 초안을 바로 쓸 수 있다", async () => {
  const d = deferred<string>();
  propose.mockReturnValue(d.promise);
  await draftWithNewTopic();
  expect(within(draftCard()).getByRole("status")).toHaveTextContent(
    "과거 주제가 남은 표현을 찾는 중입니다",
  );
  expect(within(draftCard()).getByRole("button", { name: "중지" })).toBeInTheDocument();
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(within(draftCard()).getByText(/다\. 장소: AI 융합교실/)).toBeInTheDocument();
  expect(drafts()).toHaveLength(0); // 실행이 끝날 때 한 번 기록한다
  await act(async () => d.resolve(edits(["AI 융합교실", "컴퓨터실"])));
  expect(within(draftCard()).queryByRole("button", { name: "중지" })).not.toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 1, autoDiscarded: 0 })]);
});

it("주제를 확정하지 않았으면 실행하지 않는다", async () => {
  await searchAndSelectHackathon();
  await makeDraft();
  expect(propose).not.toHaveBeenCalled();
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(within(draftCard()).queryByRole("status")).not.toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
});

it("모든 교체가 버려지면 안내하고 치환 초안을 유지한다", async () => {
  propose.mockResolvedValue(edits(["1. 관련", "2. 관련"]));
  await draftWithNewTopic();
  expect(
    await within(draftCard()).findByText("자동으로 바꿀 표현을 찾지 못했습니다"),
  ).toBeInTheDocument();
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(within(draftCard()).getByText(/1\. 관련: 2026학년도 학교교육계획/)).toBeInTheDocument();
  expect(autoTexts()).toEqual([]);
  expect(autoList()).not.toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 1 })]);
});

it("빈 교체 목록도 같은 안내", async () => {
  propose.mockResolvedValue('{"edits":[]}');
  await draftWithNewTopic();
  expect(
    await within(draftCard()).findByText("자동으로 바꿀 표현을 찾지 못했습니다"),
  ).toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
});

it.each([
  ["시간 초과", () => propose.mockRejectedValue(new Error("timeout"))],
  ["Worker 오류", () => propose.mockRejectedValue(new Error("worker-error"))],
  ["엔진 준비 안 됨", () => propose.mockRejectedValue(new Error("not-ready"))],
  ["JSON이 아닌 응답", () => propose.mockResolvedValue("모르겠습니다")],
])("%s도 같은 안내", async (_name, arrange) => {
  arrange();
  await draftWithNewTopic();
  expect(
    await within(draftCard()).findByText("자동으로 바꿀 표현을 찾지 못했습니다"),
  ).toBeInTheDocument();
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(within(draftCard()).getByText(/다\. 장소: AI 융합교실/)).toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
});

it("중지를 누르면 interrupt하고, 늦게 온 결과를 적용하지 않는다", async () => {
  const d = deferred<string>();
  propose.mockReturnValue(d.promise);
  await draftWithNewTopic();
  await user.click(within(draftCard()).getByRole("button", { name: "중지" }));
  expect(interrupt).toHaveBeenCalledTimes(1);
  expect(within(draftCard()).getByRole("status")).toHaveTextContent("자동 교체를 중지했습니다");
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
  await act(async () => d.resolve(edits(["AI 융합교실", "컴퓨터실"])));
  expect(autoTexts()).toEqual([]);
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(within(draftCard()).getByText(/다\. 장소: AI 융합교실/)).toBeInTheDocument();
  expect(within(draftCard()).getByRole("status")).toHaveTextContent("자동 교체를 중지했습니다");
  expect(drafts()).toHaveLength(1);
});

it("중지로 interrupted가 와도 처리되지 않은 거절이 없다", async () => {
  const d = deferred<string>();
  propose.mockReturnValue(d.promise);
  interrupt.mockImplementation(() => d.reject(new Error("interrupted")));
  await draftWithNewTopic();
  await user.click(within(draftCard()).getByRole("button", { name: "중지" }));
  await act(async () => {
    await Promise.resolve();
  });
  expect(within(draftCard()).getByRole("status")).toHaveTextContent("자동 교체를 중지했습니다");
  expect(drafts()).toHaveLength(1);
});

it("결과가 오기 전에 초안을 다시 만들거나 다른 기안을 고르면 늦은 결과를 버린다", async () => {
  const first = deferred<string>();
  const second = deferred<string>();
  propose.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  await draftWithNewTopic();
  await makeDraft();
  expect(propose).toHaveBeenCalledTimes(2);
  expect(interrupt).toHaveBeenCalledTimes(1);
  // 앞의 실행은 바뀐 순간 0/0으로 한 번 기록된다
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
  await act(async () => first.resolve(edits(["AI 융합교실", "컴퓨터실"])));
  expect(autoTexts()).toEqual([]);
  expect(within(draftCard()).getByRole("status")).toHaveTextContent(
    "과거 주제가 남은 표현을 찾는 중입니다",
  );

  await user.click(
    screen.getAllByTestId("result-item").find((el) => el.textContent?.includes("코딩 캠프"))!,
  );
  expect(screen.queryByText("치환 초안")).not.toBeInTheDocument();
  expect(drafts()).toHaveLength(2);
  expect(interrupt).toHaveBeenCalledTimes(2);
  await act(async () => second.resolve(edits(["AI 융합교실", "컴퓨터실"])));
  expect(screen.queryByTestId("highlight-auto")).not.toBeInTheDocument();
  expect(screen.queryByText("이 PC에서 자동 생성")).not.toBeInTheDocument();
  expect(drafts()).toHaveLength(2);
  expect(
    drafts().every((e) => e.type === "draft" && e.autoApplied === 0 && e.autoDiscarded === 0),
  ).toBe(true);
});

it("초안을 다시 만들면 앞의 실행을 interrupt하고, 새 실행은 자기 결과를 적용한다", async () => {
  const first = deferred<string>();
  const second = deferred<string>();
  propose.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  // 실제 클라이언트처럼 interrupt는 그 순간 진행 중인 요청만 interrupted로 끝낸다
  interrupt.mockImplementationOnce(() => first.reject(new Error("interrupted")));
  await draftWithNewTopic();
  await makeDraft();
  expect(interrupt).toHaveBeenCalledTimes(1);
  expect(propose).toHaveBeenCalledTimes(2);
  expect(within(draftCard()).getByRole("status")).toHaveTextContent(
    "과거 주제가 남은 표현을 찾는 중입니다",
  );
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);

  await act(async () => second.resolve(edits(["AI 융합교실", "컴퓨터실"])));
  expect(within(draftCard()).getByText("이 PC에서 자동 생성")).toBeInTheDocument();
  expect(autoTexts()).toEqual(["컴퓨터실"]);
  expect(interrupt).toHaveBeenCalledTimes(1);
  expect(drafts()).toEqual([
    expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 }),
    expect.objectContaining({ autoApplied: 1, autoDiscarded: 0 }),
  ]);
});

it("다른 기안을 고르면 진행 중인 실행을 한 번 interrupt한다", async () => {
  propose.mockReturnValue(deferred<string>().promise);
  await draftWithNewTopic();
  await user.click(
    screen.getAllByTestId("result-item").find((el) => el.textContent?.includes("코딩 캠프"))!,
  );
  expect(interrupt).toHaveBeenCalledTimes(1);
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
});

it("실행 중에 화면이 사라지면 interrupt하고 한 번만 0/0으로 기록하며, 늦은 결과로 경고가 나지 않는다", async () => {
  const d = deferred<string>();
  propose.mockReturnValue(d.promise);
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await draftWithNewTopic();
    expect(drafts()).toHaveLength(0);
    cleanup(); // unmount
    expect(interrupt).toHaveBeenCalledTimes(1);
    expect(drafts()).toEqual([
      expect.objectContaining({ docId: "d-0001", autoApplied: 0, autoDiscarded: 0 }),
    ]);
    await act(async () => d.resolve(edits(["AI 융합교실", "컴퓨터실"])));
    expect(drafts()).toHaveLength(1);
    expect(interrupt).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
  } finally {
    consoleError.mockRestore();
  }
});

it("선생님이 원래와 같은 값을 입력해도 그 값 안은 바꾸지 않는다", async () => {
  propose.mockResolvedValue(edits(["희망 학생", "참가 학생"]));
  await searchAndSelectHackathon();
  await user.type(
    within(changeCard()).getByRole("textbox", { name: "대상" }),
    "1~2학년 희망 학생 40명",
  );
  await setTopic("코딩 캠프");
  await makeDraft();
  expect(
    await within(draftCard()).findByText("자동으로 바꿀 표현을 찾지 못했습니다"),
  ).toBeInTheDocument();
  expect(within(draftCard()).getByText(/나\. 대상: 1~2학년 희망 학생 40명/)).toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 1 })]);
});

it("결과가 오기 전에 초안을 고쳤으면 고친 초안으로 검증한다", async () => {
  const d = deferred<string>();
  propose.mockReturnValue(d.promise);
  await draftWithNewTopic();
  await user.click(within(draftCard()).getByRole("button", { name: /다\. 장소/ }));
  const area = within(draftCard()).getByRole("textbox", { name: "초안 문단 편집" });
  await user.clear(area);
  await user.type(area, "  다. 장소: 시청각실");
  await user.tab();
  await act(async () => d.resolve(edits(["AI 융합교실", "컴퓨터실"])));
  expect(within(draftCard()).getByText("자동으로 바꿀 표현을 찾지 못했습니다")).toBeInTheDocument();
  expect(within(draftCard()).getByText(/다\. 장소: 시청각실/)).toBeInTheDocument();
  expect(autoTexts()).toEqual([]);
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 1 })]);
});

it("되돌리기는 그 교체만 되돌리고 목록에서 뺀다", async () => {
  propose.mockResolvedValue(edits(["AI 융합교실", "컴퓨터실"], ["재료 및 시상", "재료비"]));
  await draftWithNewTopic();
  await within(draftCard()).findByText("이 PC에서 자동 생성");
  expect(autoTexts()).toEqual(["컴퓨터실", "재료비"]);
  const items = () => within(autoList()!).getAllByRole("listitem");
  expect(items()).toHaveLength(2);

  await user.click(within(items()[0]).getByRole("button", { name: "되돌리기" }));
  expect(within(draftCard()).getByText(/다\. 장소: AI 융합교실/)).toBeInTheDocument();
  expect(items().map((li) => li.firstChild?.textContent)).toEqual(["재료 및 시상 → 재료비"]);
  expect(autoTexts()).toEqual(["재료비"]);
  expect(within(draftCard()).getByText("이 PC에서 자동 생성")).toBeInTheDocument();

  await user.click(within(items()[0]).getByRole("button", { name: "되돌리기" }));
  expect(within(draftCard()).getByRole("button", { name: "재료 및 시상" })).toBeInTheDocument();
  expect(autoList()).not.toBeInTheDocument();
  expect(autoTexts()).toEqual([]);
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(drafts()).toHaveLength(1);
});

it("엔진이 준비되지 않았으면 기다리지 않고 안내만 한다", async () => {
  const g = fakeGenerator({}, "loading");
  await searchAndSelectHackathon(g);
  await setTopic("코딩 캠프");
  await makeDraft();
  expect(within(draftCard()).getByRole("status")).toHaveTextContent(
    "초안 보조 모델을 준비하는 중입니다",
  );
  expect(propose).not.toHaveBeenCalled();
  expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
});

it.each(["ready", "failed", "idle"] as const)(
  "엔진 불러오기가 %s로 끝나면 준비 중 안내를 지우고, 뒤늦게 실행하지는 않는다",
  async (end) => {
    const props = { data: sample, embedder: failedEmbedder, now: () => new Date(2026, 10, 25) };
    const { rerender } = render(
      <WriteScreen {...props} generator={fakeGenerator({}, "loading")} />,
    );
    await user.type(screen.getByRole("textbox", { name: "검색어" }), "AI 해커톤 운영 계획{Enter}");
    await screen.findAllByTestId("result-item");
    await setTopic("코딩 캠프");
    await makeDraft();
    expect(within(draftCard()).getByRole("status")).toHaveTextContent(
      "초안 보조 모델을 준비하는 중입니다",
    );
    rerender(<WriteScreen {...props} generator={fakeGenerator({}, end)} />);
    expect(within(draftCard()).queryByRole("status")).not.toBeInTheDocument();
    expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();
    expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
  },
);

it("엔진이 실패했으면 아무 안내도 하지 않는다", async () => {
  await draftWithNewTopic(fakeGenerator({}, "failed"));
  expect(propose).not.toHaveBeenCalled();
  expect(within(draftCard()).queryByRole("status")).not.toBeInTheDocument();
  expect(drafts()).toHaveLength(1);
});

it("사용 기록의 draft 사건에 적용과 버려진 건수만 남긴다", async () => {
  propose.mockResolvedValue(edits(["AI 융합교실", "컴퓨터실"], ["1. 관련", "2. 관련"]));
  await draftWithNewTopic();
  await within(draftCard()).findByText("이 PC에서 자동 생성");
  const last = drafts().at(-1);
  expect(last).toMatchObject({ type: "draft", docId: "d-0001", autoApplied: 1, autoDiscarded: 1 });
  expect(drafts()).toHaveLength(1);
  const logged = JSON.stringify(usage());
  for (const text of ["컴퓨터실", "AI 융합교실", "관련", "코딩 캠프", "해커톤"])
    expect(logged).not.toContain(text);
});

it("형식이 틀린 항목은 버려진 건수에 더한다", async () => {
  propose.mockResolvedValue(
    '{"edits":[{"find":"AI 융합교실","replace":"컴퓨터실"},{"find":1},"x"]}',
  );
  await draftWithNewTopic();
  await within(draftCard()).findByText("이 PC에서 자동 생성");
  expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 1, autoDiscarded: 2 })]);
});

it("generator가 없거나 autoReplace가 false면 1부와 같다", async () => {
  for (const g of [null, fakeGenerator({ autoReplace: false }), fakeGenerator({ client: null })]) {
    vi.mocked(appendUsage).mockClear();
    await draftWithNewTopic(g);
    expect(within(draftCard()).getByText("치환 초안")).toBeInTheDocument();
    expect(within(draftCard()).queryByRole("status")).not.toBeInTheDocument();
    expect(autoList()).not.toBeInTheDocument();
    expect(drafts()).toEqual([expect.objectContaining({ autoApplied: 0, autoDiscarded: 0 })]);
    cleanup();
  }
  expect(propose).not.toHaveBeenCalled();
});

it("기본 서식에서는 실행하지 않는다", async () => {
  renderWrite();
  await user.type(screen.getByRole("textbox", { name: "검색어" }), "급식실 방역 소독{Enter}");
  await screen.findByText("유사한 기안을 찾지 못했습니다");
  await user.click(screen.getByRole("button", { name: "운영 계획" }));
  await user.type(within(changeCard()).getByRole("textbox", { name: "행사명" }), "코딩 캠프");
  await makeDraft();
  expect(propose).not.toHaveBeenCalled();
  expect(within(draftCard()).queryByRole("status")).not.toBeInTheDocument();
});

it("자동 교체 기본값이 꺼짐(지금 배포값)이면 쓰기 화면에 내려받기 제안이 없다", () => {
  renderWrite(
    fakeGenerator(
      {
        offerPending: true,
        autoReplace: false,
        capability: { status: "not-downloaded", modelId: "test-model", checkedAt: "" },
      },
      "idle",
    ),
  );
  expect(
    screen.queryByText("이 PC에서 초안 보조 모델을 사용할 수 있습니다"),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "나중에" })).not.toBeInTheDocument();
});

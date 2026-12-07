// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fixture from "../../../fixtures/dist/gian-sample-2026-11.json";
import casesJson from "../../../fixtures/eval/cases.json";
import { GENERATOR } from "../../config";
import { type EvalCase, type EvalRow } from "../../core/evalMetrics";
import type { GeneratorClient, GeneratorState } from "../../ml/generatorClient";
import { gpuWith } from "../../ml/testGpu";
import { parseRoute } from "../useHashRoute";
import { EvalApp } from "./EvalApp";

const cases = casesJson as EvalCase[];
const big = { maxStorageBufferBindingSize: 2 ** 30, maxBufferSize: 2 ** 31 };
const dataFile = () =>
  new File([JSON.stringify(fixture)], "gian-data.json", { type: "application/json" });

afterEach(cleanup);

interface Fake {
  client: GeneratorClient;
  calls: () => number;
  interrupt: ReturnType<typeof vi.fn>;
  unload: ReturnType<typeof vi.fn>;
}

// proposeEdits answers by call order (the screen measures cases one at a time, in file order).
function fakes(answer: (i: number, c: EvalCase) => string | Error | "hang") {
  const made: Fake[] = [];
  const makeClient = (modelId: string): GeneratorClient => {
    let state: GeneratorState = { status: "idle", progress: 0, text: "" };
    const fns = new Set<(s: GeneratorState) => void>();
    const set = (s: GeneratorState) => {
      state = s;
      fns.forEach((f) => f(s));
    };
    let n = 0;
    let rejectHang: ((e: Error) => void) | null = null;
    const interrupt = vi.fn(() => rejectHang?.(new Error("interrupted")));
    const unload = vi.fn(async () => {
      set({ status: "idle", progress: 0, text: "" });
    });
    const client: GeneratorClient = {
      modelId,
      getState: () => state,
      subscribe: (fn) => {
        fns.add(fn);
        return () => {
          fns.delete(fn);
        };
      },
      isCached: async () => true,
      load: () => {
        set({ status: "loading", progress: 0.5, text: "" });
        queueMicrotask(() => set({ status: "ready", progress: 1, text: "" }));
      },
      measureSpeed: async () => 10,
      proposeEdits: (_m) => {
        const i = n++;
        const r = answer(i, cases[i]);
        if (r === "hang")
          return new Promise<string>((_, rej) => {
            rejectHang = rej;
          });
        return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
      },
      interrupt,
      unload,
    };
    made.push({ client, calls: () => n, interrupt, unload });
    return client;
  };
  return { makeClient, made };
}

// A good answer keeps each term's numbers ("학부모 73명"): edits that change numbers are discarded (number-change).
const keptNumbers = (t: string) => (t.match(/\d[\d,]*/g) ?? []).map((n) => ` ${n}`).join("");
const good = (_i: number, c: EvalCase) =>
  JSON.stringify({
    edits: c.oldTerms.map((t, k) => ({
      find: t,
      replace: `새표현${"가나다라마바"[k]}${keptNumbers(t)}`,
    })),
  });

async function setup(
  answer: Parameters<typeof fakes>[0] = good,
  gpu: GPU | null = gpuWith(["shader-f16"], big),
  download = vi.fn(),
) {
  const f = fakes(answer);
  let t = 0;
  const user = userEvent.setup();
  render(
    <EvalApp
      makeClient={f.makeClient}
      gpu={gpu ?? undefined}
      now={() => (t += 1000)}
      download={download}
    />,
  );
  return { f, user, download };
}

async function pickFile(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(screen.getByLabelText("데이터 파일 선택 입력"), dataFile());
  await screen.findByText(/데이터 파일을 불러왔습니다/);
}

async function measureAll(user: ReturnType<typeof userEvent.setup>) {
  await pickFile(user);
  const radio = await screen.findByRole("radio", { name: GENERATOR.candidates[0] });
  await waitFor(() => expect(radio).toBeEnabled());
  await user.click(radio);
  await user.click(screen.getByRole("button", { name: "측정 시작" }));
}

const bodyRows = () =>
  within(screen.getByRole("table", { name: "사례별 결과" }))
    .getAllByRole("row")
    .slice(1);

test("#/eval 경로", () => expect(parseRoute("#/eval")).toEqual({ screen: "eval" }));

test("가상 데이터 파일로 모든 사례를 측정하고 판정을 보여 준다", async () => {
  const { user } = await setup();
  expect(screen.getByRole("heading", { name: "자동 교체 품질 측정" })).toBeInTheDocument();
  await measureAll(user);
  await waitFor(() => expect(bodyRows()).toHaveLength(cases.length));
  expect(
    await screen.findByText("통과", { selector: "[data-testid=verdict]" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      new RegExp(
        `^사례 ${cases.length}건\\(20건 이상\\) · 잘못 바뀐 표현 0건\\(0건\\) · 과거 주제 표현 \\d+ → \\d+\\(줄어야 함\\) · 30초 초과 0건\\(0건\\)$`,
      ),
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "모델별 결과" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "측정 시작" })).toBeEnabled();
});

test("잘못 바뀜을 표시하면 미통과로 바뀐다", async () => {
  const { user } = await setup();
  await measureAll(user);
  await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent(/^통과$/));
  await user.click(screen.getAllByRole("checkbox", { name: "잘못 바뀜" })[0]);
  expect(screen.getByTestId("verdict")).toHaveTextContent(/^미통과$/);
  expect(screen.getByText(/잘못 바뀐 표현 1건\(0건\)/)).toBeInTheDocument();
  await user.click(screen.getAllByRole("checkbox", { name: "잘못 바뀜" })[0]);
  expect(screen.getByTestId("verdict")).toHaveTextContent(/^통과$/);
});

test("사양을 통과하지 못한 후보는 고를 수 없다", async () => {
  await setup(good, null);
  for (const id of GENERATOR.candidates)
    expect(await screen.findByRole("radio", { name: id })).toBeDisabled();
  expect((await screen.findAllByText("WebGPU 없음")).length).toBe(GENERATOR.candidates.length);
  expect(screen.getByRole("button", { name: "측정 시작" })).toBeDisabled();
});

test("사양 상태는 후보마다 어댑터 설명이나 실패 이유", async () => {
  await setup(good, gpuWith([], big));
  expect((await screen.findAllByText("shader-f16 없음")).length).toBeGreaterThan(0);
  cleanup();
  await setup(good, gpuWith(["shader-f16"], big, { description: "Test GPU" }));
  expect((await screen.findAllByText("사용 가능 · Test GPU")).length).toBe(
    GENERATOR.candidates.length,
  );
});

test("데이터 파일에 없는 사례는 건너뛴다고 알린다", async () => {
  const { user } = await setup();
  const small = { ...fixture, documents: fixture.documents.filter((d) => d.id !== cases[0].docId) };
  await user.upload(
    screen.getByLabelText("데이터 파일 선택 입력"),
    new File([JSON.stringify(small)], "s.json"),
  );
  expect(
    await screen.findByText(/이 데이터 파일에 없는 사례 \d+건은 건너뜁니다/),
  ).toBeInTheDocument();
});

test("데이터 파일이 올바르지 않으면 오류를 보여 준다", async () => {
  const { user } = await setup();
  await user.upload(screen.getByLabelText("데이터 파일 선택 입력"), new File(["{}"], "bad.json"));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});

test("오류는 행마다 표시하고 JSON이 아니면 남은 표현이 그대로다", async () => {
  const { user } = await setup((i, c) =>
    i === 0
      ? new Error("timeout")
      : i === 1
        ? "죄송합니다"
        : i === 2
          ? new Error("worker-error")
          : good(i, c),
  );
  await measureAll(user);
  await waitFor(() => expect(bodyRows()).toHaveLength(cases.length));
  const rows = bodyRows();
  expect(rows[0]).toHaveTextContent("시간 초과");
  expect(rows[1]).toHaveTextContent("JSON이 아님");
  expect(rows[2]).toHaveTextContent("실행 실패");
  expect(screen.getByTestId("verdict")).toHaveTextContent(/^미통과$/);
  expect(screen.getByText(/30초 초과 1건\(0건\)/)).toBeInTheDocument();
});

test("중지하면 interrupt하고 남은 사례를 건너뛴다", async () => {
  const { f, user } = await setup((i, c) => (i === 2 ? "hang" : good(i, c)));
  await measureAll(user);
  await screen.findByText(`사례 3/${cases.length} 측정 중`);
  await user.click(screen.getByRole("button", { name: "중지" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "측정 시작" })).toBeEnabled());
  expect(f.made[0].interrupt).toHaveBeenCalled();
  expect(bodyRows()).toHaveLength(2);
  expect(f.made[0].calls()).toBe(3);
});

test("모델을 불러오는 중에는 진행률을 보여 주고 실패하면 실행 실패", async () => {
  const f = fakes(good);
  const make = (id: string) => {
    const c = f.makeClient(id);
    c.load = () => {};
    return c;
  };
  const user = userEvent.setup();
  render(
    <EvalApp
      makeClient={make}
      gpu={gpuWith(["shader-f16"], big)}
      now={() => 0}
      download={vi.fn()}
    />,
  );
  await pickFile(user);
  const radio = await screen.findByRole("radio", { name: GENERATOR.candidates[0] });
  await waitFor(() => expect(radio).toBeEnabled());
  await user.click(radio);
  await user.click(screen.getByRole("button", { name: "측정 시작" }));
  await screen.findByText("모델 불러오는 중 0%");
});

test("불러오기가 실패하면 실행 실패를 보여 주고 멈춘다", async () => {
  const f = fakes(good);
  const make = (id: string) => {
    const c = f.makeClient(id);
    const subs = new Set<(s: GeneratorState) => void>();
    c.subscribe = (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    };
    c.load = () =>
      queueMicrotask(() => subs.forEach((fn) => fn({ status: "failed", progress: 0, text: "" })));
    return c;
  };
  const user = userEvent.setup();
  render(
    <EvalApp
      makeClient={make}
      gpu={gpuWith(["shader-f16"], big)}
      now={() => 0}
      download={vi.fn()}
    />,
  );
  await pickFile(user);
  const radio = await screen.findByRole("radio", { name: GENERATOR.candidates[0] });
  await waitFor(() => expect(radio).toBeEnabled());
  await user.click(radio);
  await user.click(screen.getByRole("button", { name: "측정 시작" }));
  expect(await screen.findByText("실행 실패")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "측정 시작" })).toBeEnabled();
});

test("다른 후보로 바꾸면 앞 클라이언트를 내린다", async () => {
  const { f, user } = await setup();
  await measureAll(user);
  await waitFor(() => expect(bodyRows()).toHaveLength(cases.length));
  await user.click(screen.getByRole("radio", { name: GENERATOR.candidates[1] }));
  expect(f.made[0].unload).toHaveBeenCalled();
});

test("모델별 결과는 측정한 모델마다 한 줄", async () => {
  const { user } = await setup();
  await measureAll(user);
  await waitFor(() => expect(bodyRows()).toHaveLength(cases.length));
  await user.click(screen.getByRole("radio", { name: GENERATOR.candidates[1] }));
  await user.click(screen.getByRole("button", { name: "측정 시작" }));
  await waitFor(() =>
    expect(
      within(screen.getByRole("table", { name: "모델별 결과" })).getAllByRole("row"),
    ).toHaveLength(3),
  );
});

test("결과 내려받기의 파일 이름과 내용", async () => {
  const download = vi.fn();
  const { user } = await setup(
    good,
    gpuWith(["shader-f16"], big, { description: "Test GPU" }),
    download,
  );
  await measureAll(user);
  await waitFor(() => expect(bodyRows()).toHaveLength(cases.length));
  await user.click(screen.getByRole("button", { name: "결과 내려받기" }));
  const [name, text] = download.mock.calls[0] as [string, string];
  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  expect(name).toBe(`gian-eval-${GENERATOR.candidates[0]}-${ymd}.json`);
  const out = JSON.parse(text) as {
    measuredAt: string;
    modelId: string;
    adapter: string;
    rows: EvalRow[];
    verdict: { pass: boolean; cases: number };
  };
  expect(out.modelId).toBe(GENERATOR.candidates[0]);
  expect(out.adapter).toBe("Test GPU");
  expect(out.rows).toHaveLength(cases.length);
  expect(out.verdict.cases).toBe(cases.length);
  expect(new Date(out.measuredAt).toISOString()).toBe(out.measuredAt);
});

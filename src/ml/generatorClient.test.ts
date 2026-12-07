// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGeneratorClient, type GeneratorState, type WebLLMModule } from "./generatorClient";
import { generationRequest } from "./generatorCore";

const ID = "gemma3-1b-it-q4f16_1-MLC";
const never = () => new Promise<never>(() => {});

let engine: {
  chat: { completions: { create: ReturnType<typeof vi.fn> } };
  interruptGenerate: ReturnType<typeof vi.fn>;
  unload: ReturnType<typeof vi.fn>;
};
let create: ReturnType<typeof vi.fn>;
let hasModelInCache: ReturnType<typeof vi.fn>;
let fakeWorker: { terminate: ReturnType<typeof vi.fn>; onerror: (() => void) | null };
let loadWebLLM: () => Promise<WebLLMModule>;
const prebuiltAppConfig = {
  model_list: [
    {
      model_id: ID,
      model: "https://huggingface.co/mlc-ai/x",
      model_lib: "https://raw.githubusercontent.com/y.wasm",
    },
  ],
};

beforeEach(() => {
  engine = {
    chat: { completions: { create: vi.fn() } },
    interruptGenerate: vi.fn(),
    unload: vi.fn().mockResolvedValue(undefined),
  };
  fakeWorker = { terminate: vi.fn(), onerror: null };
  create = vi.fn(async (_w, _id, opts) => {
    opts.initProgressCallback({ progress: 0.5, text: "절반", timeElapsed: 1 });
    return engine;
  });
  hasModelInCache = vi.fn().mockResolvedValue(true);
  loadWebLLM = vi.fn(
    async () =>
      ({
        CreateWebWorkerMLCEngine: create,
        hasModelInCache,
        prebuiltAppConfig,
      }) as unknown as WebLLMModule,
  );
});
afterEach(() => {
  vi.useRealTimers();
});

const make = (timeLimitMs?: number, unloadWaitMs?: number) =>
  createGeneratorClient(ID, {
    loadWebLLM,
    makeWorker: () => fakeWorker as unknown as Worker,
    timeLimitMs,
    unloadWaitMs,
  });
const respond = (r: unknown) => engine.chat.completions.create.mockResolvedValue(r);
const hang = () => engine.chat.completions.create.mockImplementation(never);
const ready = async (c: ReturnType<typeof make>) => {
  c.load();
  await vi.waitFor(() => expect(c.getState().status).toBe("ready"));
};

describe("generatorClient", () => {
  it("불러오는 동안 진행률을 알리고 준비되면 ready", async () => {
    const c = make();
    const seen: GeneratorState[] = [];
    c.subscribe((s) => seen.push(s));
    c.load();
    await vi.waitFor(() => expect(c.getState().status).toBe("ready"));
    expect(seen.map((s) => s.status)).toEqual(["loading", "loading", "ready"]);
    expect(seen[1].progress).toBe(0.5);
    expect(seen[1].text).toBe("절반");
    expect(create).toHaveBeenCalledWith(
      fakeWorker,
      ID,
      expect.objectContaining({
        appConfig: expect.objectContaining({ model_list: expect.any(Array) }),
      }),
    );
    expect(loadWebLLM).toHaveBeenCalledTimes(1);
  });

  it("엔진을 만들다 실패하면 failed이고 Worker를 끝내며, 다시 load할 수 있다", async () => {
    create.mockRejectedValueOnce(new Error("boom"));
    const c = make();
    c.load();
    await vi.waitFor(() => expect(c.getState().status).toBe("failed"));
    expect(fakeWorker.terminate).toHaveBeenCalledTimes(1);
    c.load();
    await vi.waitFor(() => expect(c.getState().status).toBe("ready"));
    expect(loadWebLLM).toHaveBeenCalledTimes(1);
  });

  it("교체 제안은 generationRequest를 보내고 응답 글자를 돌려준다", async () => {
    const c = make();
    await ready(c);
    respond({ choices: [{ message: { content: '{"edits":[]}' } }] });
    expect(await c.proposeEdits({ system: "s", user: "u" })).toBe('{"edits":[]}');
    expect(engine.chat.completions.create).toHaveBeenCalledWith(
      generationRequest(ID, { system: "s", user: "u" }, 512),
    );
  });

  it("시간을 넘기면 생성을 중지하고 timeout", async () => {
    const c = make();
    await ready(c);
    vi.useFakeTimers();
    hang();
    const p = c.proposeEdits({ system: "s", user: "u" });
    const assertion = expect(p).rejects.toThrow("timeout");
    vi.advanceTimersByTime(30_000);
    await assertion;
    expect(engine.interruptGenerate).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("끝나면 시간 제한 타이머를 치운다", async () => {
    const c = make();
    await ready(c);
    vi.useFakeTimers();
    respond({ choices: [{ message: { content: "x" } }] });
    await c.proposeEdits({ system: "s", user: "u" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("interrupt하면 interrupted", async () => {
    const c = make();
    await ready(c);
    hang();
    const p = c.proposeEdits({ system: "s", user: "u" });
    c.interrupt();
    await expect(p).rejects.toThrow("interrupted");
    expect(engine.interruptGenerate).toHaveBeenCalled();
  });

  it("속도는 usage.extra.decode_tokens_per_s", async () => {
    const c = make();
    await ready(c);
    respond({
      choices: [{ message: { content: "안녕" } }],
      usage: { extra: { decode_tokens_per_s: 7.5 } },
    });
    expect(await c.measureSpeed()).toBe(7.5);
    const req = engine.chat.completions.create.mock.calls[0][0];
    expect(req.response_format).toBeUndefined();
    expect(req.max_tokens).toBe(32);
    expect(req.messages.at(-1)).toEqual({
      role: "user",
      content: "학교 공문의 첫 문장을 한 줄로 써 주세요.",
    });
  });

  it("준비되지 않았으면 proposeEdits와 measureSpeed는 not-ready로 거절", async () => {
    const c = make();
    await expect(c.proposeEdits({ system: "s", user: "u" })).rejects.toThrow("not-ready");
    await expect(c.measureSpeed()).rejects.toThrow("not-ready");
  });

  it("isCached는 hasModelInCache가 던지면 false", async () => {
    const c = make();
    expect(await c.isCached()).toBe(true);
    expect(hasModelInCache).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ model_list: expect.any(Array) }),
    );
    hasModelInCache.mockRejectedValue(new Error("x"));
    expect(await c.isCached()).toBe(false);
  });

  it("unload는 엔진을 내리고 Worker를 끝내며 idle로 돌아간다", async () => {
    const c = make();
    await ready(c);
    await c.unload();
    expect(engine.unload).toHaveBeenCalled();
    expect(fakeWorker.terminate).toHaveBeenCalled();
    expect(c.getState().status).toBe("idle");
  });

  it("엔진을 만드는 중 Worker 오류가 나면 failed이고 Worker를 끝내며, 다시 load할 수 있다", async () => {
    create.mockImplementationOnce(() => new Promise(() => {}));
    const c = make();
    c.load();
    await vi.waitFor(() => expect(fakeWorker.onerror).not.toBeNull());
    fakeWorker.onerror!();
    await vi.waitFor(() => expect(c.getState().status).toBe("failed"));
    expect(fakeWorker.terminate).toHaveBeenCalledTimes(1);
    c.load();
    await vi.waitFor(() => expect(c.getState().status).toBe("ready"));
  });

  it("준비된 뒤 Worker 오류가 나면 대기 중인 요청을 거절하고 failed", async () => {
    const c = make();
    await ready(c);
    hang();
    const p = c.proposeEdits({ system: "s", user: "u" });
    fakeWorker.onerror!();
    await expect(p).rejects.toThrow("worker-error");
    expect(c.getState().status).toBe("failed");
    expect(fakeWorker.terminate).toHaveBeenCalled();
  });

  it("engine.unload가 끝나지 않아도 unload는 Worker를 끝내고 idle로 돌아간다", async () => {
    const c = make(undefined, 5);
    await ready(c);
    engine.unload.mockImplementation(() => new Promise(() => {}));
    await c.unload();
    expect(fakeWorker.terminate).toHaveBeenCalled();
    expect(c.getState().status).toBe("idle");
  });
});

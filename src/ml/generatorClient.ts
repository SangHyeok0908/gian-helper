import type {
  AppConfig,
  CreateWebWorkerMLCEngine,
  hasModelInCache,
  MLCEngineInterface,
} from "@mlc-ai/web-llm";
import { GENERATOR } from "../config";
import { generationRequest, modelAppConfig, type ChatMessages } from "./generatorCore";
import { workerFromAsset } from "./workerFromAsset";
import workerAssetUrl from "./generator.worker.ts?worker&url";

export type GeneratorStatus = "idle" | "loading" | "ready" | "failed";
export interface GeneratorState {
  status: GeneratorStatus;
  progress: number;
  text: string;
}
export interface GeneratorClient {
  readonly modelId: string;
  getState(): GeneratorState;
  subscribe(fn: (s: GeneratorState) => void): () => void;
  isCached(): Promise<boolean>;
  load(): void;
  measureSpeed(): Promise<number>;
  proposeEdits(messages: ChatMessages): Promise<string>;
  interrupt(): void;
  unload(): Promise<void>;
}
export interface WebLLMModule {
  CreateWebWorkerMLCEngine: typeof CreateWebWorkerMLCEngine;
  hasModelInCache: typeof hasModelInCache;
  prebuiltAppConfig: AppConfig;
}

const SPEED_PROMPT = "학교 공문의 첫 문장을 한 줄로 써 주세요.";
const SPEED_MAX_TOKENS = 32;

export function createGeneratorClient(
  modelId: string,
  deps: {
    loadWebLLM?: () => Promise<WebLLMModule>;
    makeWorker?: () => Worker;
    timeLimitMs?: number;
    unloadWaitMs?: number; // 엔진을 내리는 응답을 기다리는 최대 시간
  } = {},
): GeneratorClient {
  const loadWebLLM = deps.loadWebLLM ?? (() => import("@mlc-ai/web-llm") as Promise<WebLLMModule>);
  const makeWorker = deps.makeWorker ?? (() => workerFromAsset(workerAssetUrl));
  const timeLimitMs = deps.timeLimitMs ?? GENERATOR.timeLimitMs;
  const unloadWaitMs = deps.unloadWaitMs ?? 2000;

  let state: GeneratorState = { status: "idle", progress: 0, text: "" };
  let engine: MLCEngineInterface | null = null;
  let worker: Worker | null = null;
  let modulePromise: Promise<WebLLMModule> | null = null;
  let generation = 0; // load() 또는 unload()가 불릴 때마다 올려, 낡은 load의 결과를 버린다
  const listeners = new Set<(s: GeneratorState) => void>();
  const aborters = new Set<(e: Error) => void>();

  const setState = (next: GeneratorState) => {
    state = next;
    listeners.forEach((fn) => fn(state));
  };
  const getModule = () =>
    (modulePromise ??= loadWebLLM().catch((e) => {
      modulePromise = null;
      throw e;
    }));
  const appConfigOf = (m: WebLLMModule) =>
    modelAppConfig(m.prebuiltAppConfig, [modelId], GENERATOR);

  const complete = async (
    request: Parameters<MLCEngineInterface["chat"]["completions"]["create"]>[0],
    limitMs?: number,
  ) => {
    if (state.status !== "ready" || !engine) throw new Error("not-ready");
    const eng = engine;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort!: (e: Error) => void;
    const aborted = new Promise<never>((_, reject) => {
      abort = reject;
    });
    aborters.add(abort);
    if (limitMs !== undefined) {
      timer = setTimeout(() => {
        eng.interruptGenerate();
        abort(new Error("timeout"));
      }, limitMs);
    }
    try {
      return (await Promise.race([eng.chat.completions.create(request), aborted])) as {
        choices: { message: { content: string | null } }[];
        usage?: { extra?: { decode_tokens_per_s?: number } };
      };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      aborters.delete(abort);
    }
  };

  return {
    modelId,
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    async isCached() {
      try {
        const m = await getModule();
        return await m.hasModelInCache(modelId, appConfigOf(m));
      } catch {
        return false;
      }
    },
    load() {
      if (state.status !== "idle" && state.status !== "failed") return;
      const mine = ++generation;
      setState({ status: "loading", progress: 0, text: "" });
      void (async () => {
        let w: Worker | null = null;
        try {
          const m = await getModule();
          if (mine !== generation) return;
          w = makeWorker();
          worker = w;
          // WebLLM의 엔진은 Worker의 onerror를 듣지 않아 Worker가 죽으면 영원히 기다린다.
          let workerFailed!: (e: Error) => void;
          const dead = new Promise<never>((_, reject) => {
            workerFailed = reject;
          });
          w.onerror = () => {
            const err = new Error("worker-error");
            workerFailed(err);
            if (mine !== generation || state.status !== "ready") return;
            [...aborters].forEach((a) => a(err));
            w?.terminate();
            worker = null;
            engine = null;
            setState({ status: "failed", progress: 0, text: "" });
          };
          const created = await Promise.race([
            m.CreateWebWorkerMLCEngine(w, modelId, {
              appConfig: appConfigOf(m),
              initProgressCallback: (r) => {
                if (mine === generation)
                  setState({ status: "loading", progress: r.progress, text: r.text });
              },
            }),
            dead,
          ]);
          if (mine !== generation) {
            created.unload().catch(() => {});
            return;
          }
          engine = created;
          setState({ status: "ready", progress: 1, text: state.text });
        } catch {
          if (mine !== generation) return;
          w?.terminate();
          if (worker === w) worker = null;
          engine = null;
          setState({ status: "failed", progress: 0, text: "" });
        }
      })();
    },
    async measureSpeed() {
      const { response_format: _omit, ...base } = generationRequest(
        modelId,
        { system: "", user: SPEED_PROMPT },
        SPEED_MAX_TOKENS,
      );
      // 속도 측정에는 시스템 문장이 필요 없다.
      const request = { ...base, messages: [{ role: "user" as const, content: SPEED_PROMPT }] };
      const res = await complete(request);
      return res.usage?.extra?.decode_tokens_per_s ?? 0;
    },
    async proposeEdits(messages) {
      const res = await complete(
        generationRequest(modelId, messages, GENERATOR.maxTokens),
        timeLimitMs,
      );
      return res.choices[0]?.message.content ?? "";
    },
    interrupt() {
      engine?.interruptGenerate();
      const err = new Error("interrupted");
      [...aborters].forEach((a) => a(err));
    },
    async unload() {
      generation++;
      const eng = engine;
      const w = worker;
      engine = null;
      worker = null;
      const err = new Error("interrupted");
      [...aborters].forEach((a) => a(err));
      try {
        // Worker가 죽었으면 unload 응답이 오지 않으므로 기다리는 시간을 제한한다.
        let t: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          eng?.unload(),
          new Promise((r) => {
            t = setTimeout(r, unloadWaitMs);
          }),
        ]).finally(() => clearTimeout(t));
      } catch {
        /* 이미 내려간 엔진 */
      } finally {
        w?.terminate();
      }
      setState({ status: "idle", progress: 0, text: "" });
    },
  };
}

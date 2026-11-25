import { queryText } from "../core/search/docText";
import type { EmbedRequest, EmbedResponse } from "./embedderCore";

export type EmbedderStatus = "idle" | "loading" | "ready" | "failed";
export interface EmbedderState { status: EmbedderStatus; loaded: number; total: number }
export interface EmbedderClient { getState(): EmbedderState; subscribe(fn: (s: EmbedderState) => void): () => void; load(): void; embedQuery(query: string): Promise<Float32Array> }

const defaultMakeWorker = () => new Worker(new URL("./embedder.worker.ts", import.meta.url), { type: "module" });

export function createEmbedderClient(makeWorker: () => Worker = defaultMakeWorker): EmbedderClient {
  let state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  let worker: Worker | null = null;
  let nextId = 1;
  const listeners = new Set<(s: EmbedderState) => void>();
  const pending = new Map<number, { resolve: (v: Float32Array) => void; reject: (e: Error) => void }>();

  const setState = (next: EmbedderState) => {
    state = next;
    listeners.forEach((fn) => fn(state));
  };
  const rejectAll = (message: string) => {
    pending.forEach((p) => p.reject(new Error(message)));
    pending.clear();
  };
  const fail = (message: string) => {
    rejectAll(message);
    setState({ ...state, status: "failed" });
  };

  const onMessage = (msg: EmbedResponse) => {
    switch (msg.type) {
      case "progress": setState({ ...state, loaded: msg.loaded, total: msg.total }); break;
      case "ready": setState({ ...state, status: "ready" }); break;
      case "failed": fail(msg.message); break;
      case "result": {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        p?.resolve(msg.vectors[0]);
        break;
      }
      case "error": {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        p?.reject(new Error(msg.message));
        break;
      }
    }
  };

  return {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    load() {
      if (state.status !== "idle" && state.status !== "failed") return;
      worker?.terminate();
      worker = null;
      setState({ status: "loading", loaded: 0, total: 0 });
      try {
        const w = makeWorker();
        w.onmessage = (e: MessageEvent<EmbedResponse>) => onMessage(e.data);
        w.onerror = () => fail("worker-error");
        worker = w;
        const req: EmbedRequest = { type: "load", wasmPaths: new URL("ort/", document.baseURI).href };
        w.postMessage(req);
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e));
      }
    },
    embedQuery(query) {
      if (state.status !== "ready" || !worker) return Promise.reject(new Error("embedder-not-ready"));
      const id = nextId++;
      const req: EmbedRequest = { type: "embed", id, texts: [queryText(query)] };
      return new Promise<Float32Array>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker!.postMessage(req);
      });
    },
  };
}

import { ADMIN } from "../config";
import { passageText, queryText } from "../core/search/docText";
import type { Block } from "../core/types";
import type { EmbedRequest, EmbedResponse } from "./embedderCore";
import workerAssetUrl from "./embedder.worker.ts?worker&url";

export type EmbedderStatus = "idle" | "loading" | "ready" | "failed";
export interface EmbedderState { status: EmbedderStatus; loaded: number; total: number }
export interface EmbedderClient { getState(): EmbedderState; subscribe(fn: (s: EmbedderState) => void): () => void; load(): void; embedQuery(query: string): Promise<Float32Array>;
  /** passageText로 만든 글자를 ADMIN.embedBatch건씩 보내고, 묶음이 끝날 때마다 onProgress(끝난 건수, 전체 건수)를 부른다. */
  embedPassages(docs: { title: string; body: Block[] | null }[], onProgress?: (done: number, total: number) => void): Promise<Float32Array[]>;
}

// A worker loaded from its own network URL takes its CSP from that response's headers, which a
// <meta> tag cannot supply. A blob worker inherits the page's policy instead, so the worker starts
// from a one-line blob module that imports the real worker module by its absolute URL. Inside the
// imported module import.meta.url is still the asset's own URL, so its relative imports still work.
// The blob URL is never revoked (one ~100-byte blob per load attempt): revoking it right after
// `new Worker` could race the worker's own fetch of the blob.
const defaultMakeWorker = () => {
  const absolute = new URL(workerAssetUrl, document.baseURI).href;
  const blob = new Blob([`import ${JSON.stringify(absolute)};`], { type: "text/javascript" });
  return new Worker(URL.createObjectURL(blob), { type: "module" });
};

export function createEmbedderClient(makeWorker: () => Worker = defaultMakeWorker): EmbedderClient {
  let state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  let worker: Worker | null = null;
  let nextId = 1;
  const listeners = new Set<(s: EmbedderState) => void>();
  const pending = new Map<number, { resolve: (v: Float32Array[]) => void; reject: (e: Error) => void }>();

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
        p?.resolve(msg.vectors);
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

  const embedTexts = (texts: string[]): Promise<Float32Array[]> => {
    if (state.status !== "ready" || !worker) return Promise.reject(new Error("embedder-not-ready"));
    const id = nextId++;
    const req: EmbedRequest = { type: "embed", id, texts };
    return new Promise<Float32Array[]>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker!.postMessage(req);
    });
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
      return embedTexts([queryText(query)]).then((vectors) => vectors[0]);
    },
    async embedPassages(docs, onProgress) {
      if (state.status !== "ready" || !worker) throw new Error("embedder-not-ready");
      const out: Float32Array[] = [];
      for (let i = 0; i < docs.length; i += ADMIN.embedBatch) {
        const batch = await embedTexts(docs.slice(i, i + ADMIN.embedBatch).map(passageText));
        out.push(...batch);
        onProgress?.(out.length, docs.length);
      }
      return out;
    },
  };
}

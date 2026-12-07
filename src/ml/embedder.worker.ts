/// <reference lib="webworker" />
import {
  createEmbedder,
  type Embedder,
  type EmbedRequest,
  type EmbedResponse,
} from "./embedderCore";

const post = (m: EmbedResponse, transfer: Transferable[] = []) =>
  (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

let embedder: Promise<Embedder> | null = null;

self.onmessage = async (ev: MessageEvent<EmbedRequest>) => {
  const req = ev.data;
  if (req.type === "load") {
    embedder ??= createEmbedder({
      wasmPaths: req.wasmPaths,
      onProgress: (loaded, total) => post({ type: "progress", loaded, total }),
    });
    try {
      await embedder;
      post({ type: "ready" });
    } catch (e) {
      embedder = null;
      post({ type: "failed", message: message(e) });
    }
  } else if (req.type === "embed") {
    try {
      if (!embedder) throw new Error("embedder-not-ready");
      const vectors = await (await embedder).embed(req.texts);
      post(
        { type: "result", id: req.id, vectors },
        vectors.map((v) => v.buffer),
      );
    } catch (e) {
      post({ type: "error", id: req.id, message: message(e) });
    }
  }
};

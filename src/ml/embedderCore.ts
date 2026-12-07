import { env, pipeline } from "@huggingface/transformers";
import { EMBEDDING } from "../config";

export interface Embedder {
  embed(texts: string[]): Promise<Float32Array[]>;
} // 접두어는 호출하는 쪽이 붙인다

export type EmbedRequest =
  { type: "load"; wasmPaths: string } | { type: "embed"; id: number; texts: string[] };
export type EmbedResponse =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "result"; id: number; vectors: Float32Array[] }
  | { type: "error"; id: number; message: string };

export async function createEmbedder(
  opts: { onProgress?: (loaded: number, total: number) => void; wasmPaths?: string } = {},
): Promise<Embedder> {
  env.remoteHost = EMBEDDING.remoteHost;
  env.allowLocalModels = false;
  if (opts.wasmPaths !== undefined) {
    // Fail closed: without our wasmPaths the library falls back to loading the runtime from a CDN.
    const wasm = env.backends.onnx.wasm;
    if (!wasm) throw new Error("wasm-paths-unavailable");
    wasm.wasmPaths = opts.wasmPaths;
    if (wasm.wasmPaths !== opts.wasmPaths) throw new Error("wasm-paths-unavailable");
  }
  const { onProgress } = opts;
  const extractor = await pipeline("feature-extraction", EMBEDDING.model, {
    dtype: EMBEDDING.dtype,
    // v4 reports per-file progress and also an aggregate ("progress_total") summed over all files.
    progress_callback: onProgress
      ? (info) => {
          if (info.status === "progress_total") onProgress(info.loaded, info.total);
        }
      : undefined,
  });
  return {
    async embed(texts) {
      if (texts.length === 0) return [];
      const out = await extractor(texts, { pooling: "mean", normalize: true });
      const dim = out.dims[out.dims.length - 1];
      const data = out.data as Float32Array;
      return texts.map((_, i) => data.slice(i * dim, (i + 1) * dim));
    },
  };
}

import { beforeEach, expect, test, vi } from "vitest";

const lib = vi.hoisted(() => ({
  env: {
    remoteHost: "",
    allowLocalModels: true,
    backends: { onnx: {} as { wasm?: { wasmPaths?: unknown } } },
  },
  pipeline: vi.fn(),
}));
vi.mock("@huggingface/transformers", () => lib);

import { createEmbedder } from "./embedderCore";

beforeEach(() => {
  lib.pipeline.mockReset();
  lib.pipeline.mockResolvedValue(vi.fn());
  lib.env.backends.onnx = {};
});

test("rejects and never starts the pipeline when wasmPaths cannot be applied", async () => {
  await expect(createEmbedder({ wasmPaths: "http://localhost/ort/" })).rejects.toThrow(
    "wasm-paths-unavailable",
  );
  expect(lib.pipeline).not.toHaveBeenCalled();
});

test("applies wasmPaths before starting the pipeline", async () => {
  lib.env.backends.onnx = { wasm: {} };
  await createEmbedder({ wasmPaths: "http://localhost/ort/" });
  expect(lib.env.backends.onnx.wasm?.wasmPaths).toBe("http://localhost/ort/");
  expect(lib.pipeline).toHaveBeenCalledTimes(1);
});

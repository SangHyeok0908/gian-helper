import { describe, expect, it } from "vitest";
import { decideStatus, probeGpu } from "./capability";
import { gpuWith } from "./testGpu";

const big = { maxStorageBufferBindingSize: 2 ** 30, maxBufferSize: 2 ** 30 };

describe("probeGpu", () => {
  it.each([
    [undefined, "no-webgpu"],
    [{ requestAdapter: async () => null }, "no-adapter"],
    [
      {
        requestAdapter: async () => {
          throw new Error("x");
        },
      },
      "no-adapter",
    ],
    [gpuWith([], big), "no-shader-f16"],
    [
      gpuWith(["shader-f16"], { maxStorageBufferBindingSize: 2 ** 26, maxBufferSize: 2 ** 30 }),
      "small-limits",
    ],
  ])("%#: %s", async (gpu, reason) => {
    expect(await probeGpu(gpu as GPU | undefined, "gemma3-1b-it-q4f16_1-MLC")).toEqual({
      ok: false,
      reason,
    });
  });

  it("통과하면 어댑터 설명을 돌려주고, q4f32는 shader-f16을 묻지 않는다", async () => {
    expect(await probeGpu(gpuWith(["shader-f16"], big), "gemma3-1b-it-q4f16_1-MLC")).toEqual({
      ok: true,
      adapter: "Intel(R) UHD Graphics 620",
    });
    expect((await probeGpu(gpuWith([], big), "Qwen3-1.7B-q4f32_1-MLC")).ok).toBe(true);
  });

  it("설명이 비면 vendor를 어댑터 이름으로 쓴다", async () => {
    expect(
      await probeGpu(
        gpuWith([], big, { description: "", vendor: "apple" }),
        "Qwen3-1.7B-q4f32_1-MLC",
      ),
    ).toEqual({ ok: true, adapter: "apple" });
  });

  it("requestAdapter가 던져도 예외 없이 no-adapter로 돌려준다", async () => {
    await expect(
      probeGpu(
        {
          requestAdapter: async () => {
            throw new Error("boom");
          },
        } as unknown as GPU,
        "Qwen3-1.7B-q4f32_1-MLC",
      ),
    ).resolves.toEqual({ ok: false, reason: "no-adapter" });
  });
});

describe("decideStatus", () => {
  it("상태 판정", () => {
    const ok = { ok: true, adapter: "a" } as const;
    expect(decideStatus({ ok: false, reason: "no-adapter" }, true, 10, 4)).toBe("unavailable");
    expect(decideStatus(ok, false, undefined, 4)).toBe("not-downloaded");
    expect(decideStatus(ok, true, undefined, 4)).toBe("ready");
    expect(decideStatus(ok, true, 4, 4)).toBe("ready");
    expect(decideStatus(ok, true, 3.9, 4)).toBe("slow");
  });
});

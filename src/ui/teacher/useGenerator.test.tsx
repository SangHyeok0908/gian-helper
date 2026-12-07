// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { deleteDB } from "idb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gpuWith } from "../../ml/testGpu";
import type { GeneratorClient, GeneratorState } from "../../ml/generatorClient";
import { loadGeneratorSettings, saveGeneratorSettings } from "../../storage/generatorSettings";
import { useGenerator } from "./useGenerator";

const flags = vi.hoisted(() => ({ defaultOn: false }));
vi.mock("../../config", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../config")>();
  return {
    ...real,
    GENERATOR: {
      ...real.GENERATOR,
      get defaultOn() {
        return flags.defaultOn;
      },
    },
  };
});

const MODEL = "test-model";
const idle: GeneratorState = { status: "idle", progress: 0, text: "" };
const goodGpu = () =>
  gpuWith(["shader-f16"], { maxStorageBufferBindingSize: 2 ** 30, maxBufferSize: 2 ** 30 });

function fakeClient(opts: { cached?: boolean; speed?: number } = {}) {
  let state = idle;
  const listeners = new Set<(s: GeneratorState) => void>();
  const client = {
    modelId: MODEL,
    getState: () => state,
    subscribe: (fn: (s: GeneratorState) => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    isCached: vi.fn(async () => opts.cached ?? false),
    load: vi.fn(() => {
      client.setState({ status: "loading", progress: 0, text: "" });
    }),
    measureSpeed: vi.fn(async () => opts.speed ?? 5),
    proposeEdits: vi.fn(),
    interrupt: vi.fn(),
    unload: vi.fn(),
    setState(next: GeneratorState) {
      state = next;
      listeners.forEach((fn) => fn(state));
    },
  };
  return client;
}
const ready: GeneratorState = { status: "ready", progress: 1, text: "" };
const asClient = (c: ReturnType<typeof fakeClient>) => c as unknown as GeneratorClient;
const cap = (
  status: "ready" | "slow" | "not-downloaded",
  decodeTokensPerSec?: number,
  modelId = MODEL,
) => ({ status, modelId, checkedAt: "2026-12-01T00:00:00Z", decodeTokensPerSec });

beforeEach(async () => {
  await deleteDB("gian-helper");
});
afterEach(() => {
  cleanup();
  flags.defaultOn = false;
});

describe("useGenerator", () => {
  it("WebGPU가 없으면 unavailable로 저장하고 엔진을 건드리지 않는다", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => useGenerator(asClient(client), undefined));
    expect(result.current.capability).toBeNull();
    await waitFor(() => expect(result.current.capability?.status).toBe("unavailable"));
    expect(result.current.autoReplace).toBe(false);
    expect(result.current.offerPending).toBe(false);
    expect(client.load).not.toHaveBeenCalled();
    expect(client.isCached).not.toHaveBeenCalled();
    await waitFor(async () =>
      expect((await loadGeneratorSettings()).capability).toMatchObject({
        status: "unavailable",
        reason: "no-webgpu",
      }),
    );
  });

  it("client가 null이면 검사와 저장 없이 unavailable을 돌려준다", async () => {
    const { result } = renderHook(() => useGenerator(null, goodGpu()));
    expect(result.current.capability?.status).toBe("unavailable");
    expect(result.current.engine).toEqual(idle);
    expect(result.current.autoReplace).toBe(false);
    expect(result.current.offerPending).toBe(false);
    expect(result.current.client).toBeNull();
    act(() => {
      result.current.setAutoReplace(true);
      result.current.download();
      result.current.dismissOffer();
      result.current.recheck();
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(await loadGeneratorSettings()).toEqual({
      capability: null,
      autoReplace: null,
      offered: false,
    });
  });

  it("내려받지 않았으면 제안하고, 나중에를 누르면 다시 제안하지 않는다", async () => {
    const client = fakeClient({ cached: false });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(result.current.offerPending).toBe(true));
    expect(result.current.capability?.status).toBe("not-downloaded");
    expect(result.current.autoReplace).toBe(false);
    act(() => result.current.dismissOffer());
    expect(result.current.offerPending).toBe(false);
    await waitFor(async () => expect((await loadGeneratorSettings()).offered).toBe(true));
    expect(client.load).not.toHaveBeenCalled();
  });

  it("내려받기는 load 뒤에 속도를 재서 저장한다", async () => {
    const client = fakeClient({ cached: false, speed: 5 });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(result.current.capability?.status).toBe("not-downloaded"));
    act(() => result.current.download());
    expect(client.load).toHaveBeenCalledTimes(1);
    expect(client.measureSpeed).not.toHaveBeenCalled();
    act(() => client.setState(ready));
    await waitFor(() =>
      expect(result.current.capability).toMatchObject({ status: "ready", decodeTokensPerSec: 5 }),
    );
    expect(client.measureSpeed).toHaveBeenCalledTimes(1);
    await waitFor(async () =>
      expect((await loadGeneratorSettings()).capability).toMatchObject({
        status: "ready",
        decodeTokensPerSec: 5,
      }),
    );
  });

  it("느리면 기본값이 꺼짐이고, 켜면 켜진다", async () => {
    const client = fakeClient({ cached: false, speed: 2 });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(result.current.capability?.status).toBe("not-downloaded"));
    act(() => result.current.download());
    act(() => client.setState(ready));
    await waitFor(() => expect(result.current.capability?.status).toBe("slow"));
    expect(result.current.autoReplace).toBe(false);
    act(() => result.current.setAutoReplace(true));
    expect(result.current.autoReplace).toBe(true);
    await waitFor(async () => expect((await loadGeneratorSettings()).autoReplace).toBe(true));
  });

  it("내려받은 PC에서 자동 교체가 켜져 있으면 열자마자 엔진을 불러온다", async () => {
    await saveGeneratorSettings({ autoReplace: true, capability: cap("ready", 6) });
    const client = fakeClient({ cached: true });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(client.load).toHaveBeenCalledTimes(1));
    expect(result.current.capability).toMatchObject({ status: "ready", decodeTokensPerSec: 6 });
    expect(result.current.autoReplace).toBe(true);
    act(() => client.setState(ready));
    expect(client.measureSpeed).not.toHaveBeenCalled();
  });

  it("기본값이 켜짐이면, 고른 적이 없어도 준비된 PC에서는 열자마자 엔진을 불러온다", async () => {
    flags.defaultOn = true;
    await saveGeneratorSettings({ capability: cap("ready", 6) });
    const client = fakeClient({ cached: true });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(client.load).toHaveBeenCalledTimes(1));
    expect(result.current.autoReplace).toBe(true);
  });

  it("기본값이 켜짐이어도 느린 PC나 끈 선생님의 PC에서는 엔진을 불러오지 않는다", async () => {
    flags.defaultOn = true;
    for (const saved of [
      { capability: cap("slow", 2) },
      { autoReplace: false, capability: cap("ready", 6) },
    ]) {
      await deleteDB("gian-helper");
      await saveGeneratorSettings(saved);
      const client = fakeClient({ cached: true });
      const { result, unmount } = renderHook(() => useGenerator(asClient(client), goodGpu()));
      await waitFor(() => expect(result.current.capability?.status).toBe(saved.capability.status));
      await new Promise((r) => setTimeout(r, 20));
      expect(client.load).not.toHaveBeenCalled();
      expect(result.current.autoReplace).toBe(false);
      unmount();
    }
  });

  it("다른 모델로 잰 저장 속도는 쓰지 않는다", async () => {
    await saveGeneratorSettings({ capability: cap("slow", 1, "old-model") });
    const client = fakeClient({ cached: true });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(result.current.capability?.status).toBe("ready"));
    expect(result.current.capability?.decodeTokensPerSec).toBeUndefined();
  });

  it("속도를 모르는 채로 내려받혀 있으면 엔진을 불러온 뒤에 속도를 잰다", async () => {
    await saveGeneratorSettings({ autoReplace: true });
    const client = fakeClient({ cached: true, speed: 7 });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(client.load).toHaveBeenCalled());
    expect(client.measureSpeed).not.toHaveBeenCalled();
    act(() => client.setState(ready));
    await waitFor(() =>
      expect(result.current.capability).toMatchObject({ status: "ready", decodeTokensPerSec: 7 }),
    );
    expect(client.measureSpeed).toHaveBeenCalledTimes(1);
  });

  it("엔진을 불러오다 실패하면 capability에 load-failed를 남기고 autoReplace는 false", async () => {
    await saveGeneratorSettings({ autoReplace: true, capability: cap("ready", 6) });
    const client = fakeClient({ cached: true });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(client.load).toHaveBeenCalled());
    act(() => client.setState({ status: "failed", progress: 0, text: "" }));
    await waitFor(() => expect(result.current.capability?.reason).toBe("load-failed"));
    expect(result.current.autoReplace).toBe(false);
    await waitFor(async () =>
      expect((await loadGeneratorSettings()).capability?.reason).toBe("load-failed"),
    );
  });

  it("recheck는 사양을 다시 검사한다", async () => {
    const client = fakeClient({ cached: false });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(result.current.capability?.status).toBe("not-downloaded"));
    client.isCached.mockResolvedValue(true);
    act(() => result.current.recheck());
    await waitFor(() => expect(result.current.capability?.status).toBe("ready"));
  });

  it("마운트가 풀린 뒤에는 저장하지 않는다", async () => {
    const client = fakeClient();
    let release!: (v: boolean) => void;
    client.isCached.mockReturnValue(
      new Promise<boolean>((r) => {
        release = r;
      }),
    );
    const { unmount } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(client.isCached).toHaveBeenCalled());
    unmount();
    release(true);
    await new Promise((r) => setTimeout(r, 30));
    expect((await loadGeneratorSettings()).capability).toBeNull();
  });

  it("load-failed 뒤에 다시 불러와 준비되면 자동 교체가 돌아오고 실패 표시가 지워진다", async () => {
    await saveGeneratorSettings({ autoReplace: true, capability: cap("ready", 6) });
    const client = fakeClient({ cached: true });
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(client.load).toHaveBeenCalledTimes(1));
    act(() => client.setState({ status: "failed", progress: 0, text: "" }));
    await waitFor(() => expect(result.current.capability?.reason).toBe("load-failed"));
    expect(result.current.autoReplace).toBe(false);
    act(() => result.current.setAutoReplace(true));
    expect(client.load).toHaveBeenCalledTimes(2);
    act(() => client.setState(ready));
    await waitFor(() => expect(result.current.autoReplace).toBe(true));
    expect(result.current.capability?.reason).toBeUndefined();
    await waitFor(async () =>
      expect((await loadGeneratorSettings()).capability?.reason).toBeUndefined(),
    );
  });

  it("내려받은 직후 속도를 재는 동안에도 준비됨이고, 측정이 실패해도 그대로다", async () => {
    const client = fakeClient({ cached: false });
    let fail!: (e: Error) => void;
    client.measureSpeed.mockReturnValue(
      new Promise<number>((_, rej) => {
        fail = rej;
      }),
    );
    const { result } = renderHook(() => useGenerator(asClient(client), goodGpu()));
    await waitFor(() => expect(result.current.offerPending).toBe(true));
    act(() => result.current.download());
    act(() => client.setState(ready));
    await waitFor(() => expect(client.measureSpeed).toHaveBeenCalled());
    expect(result.current.capability?.status).toBe("ready");
    expect(result.current.offerPending).toBe(false);
    await act(async () => {
      fail(new Error("x"));
    });
    expect(result.current.capability?.status).toBe("ready");
    expect(result.current.capability?.decodeTokensPerSec).toBeUndefined();
    expect(result.current.offerPending).toBe(false);
  });
});

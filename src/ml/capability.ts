import { needsShaderF16 } from "./generatorCore";

export type ProbeFailure = "no-webgpu" | "no-adapter" | "no-shader-f16" | "small-limits";
export type GpuProbe = { ok: true; adapter: string } | { ok: false; reason: ProbeFailure };

const MIN_STORAGE_BINDING = 2 ** 27; // 128MiB
const MIN_BUFFER = 2 ** 28; // 256MiB

// WebGPU 어댑터를 확인한다. 예외를 던지지 않고 실패 사유를 돌려준다.
export async function probeGpu(gpu: GPU | undefined, modelId: string): Promise<GpuProbe> {
  if (!gpu) return { ok: false, reason: "no-webgpu" };
  let adapter: GPUAdapter | null;
  try {
    adapter = await gpu.requestAdapter();
  } catch {
    return { ok: false, reason: "no-adapter" };
  }
  if (!adapter) return { ok: false, reason: "no-adapter" };
  if (needsShaderF16(modelId) && !adapter.features.has("shader-f16")) {
    return { ok: false, reason: "no-shader-f16" };
  }
  const { maxStorageBufferBindingSize, maxBufferSize } = adapter.limits;
  if (maxStorageBufferBindingSize < MIN_STORAGE_BINDING || maxBufferSize < MIN_BUFFER) {
    return { ok: false, reason: "small-limits" };
  }
  const info = adapter.info;
  return { ok: true, adapter: info?.description || info?.vendor || "" };
}

export type CapabilityStatus = "unavailable" | "not-downloaded" | "ready" | "slow";
export interface Capability {
  status: CapabilityStatus;
  modelId: string;
  checkedAt: string;
  reason?: ProbeFailure | "load-failed";
  adapter?: string;
  decodeTokensPerSec?: number;
}

// 어댑터 확인 결과, 모델 캐시 여부, 측정한 초당 디코딩 토큰 수로 상태를 정한다.
export function decideStatus(
  probe: GpuProbe,
  cached: boolean,
  decodeTokensPerSec: number | undefined,
  minDecodeTokensPerSec: number,
): CapabilityStatus {
  if (!probe.ok) return "unavailable";
  if (!cached) return "not-downloaded";
  if (decodeTokensPerSec === undefined) return "ready";
  return decodeTokensPerSec >= minDecodeTokensPerSec ? "ready" : "slow";
}

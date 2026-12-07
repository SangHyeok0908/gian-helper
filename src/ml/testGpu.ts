// 테스트 전용: 가짜 WebGPU `GPU` 객체를 만든다. 운영 코드에서 import하지 않는다.
export function gpuWith(
  features: string[],
  limits: { maxStorageBufferBindingSize: number; maxBufferSize: number },
  info: { description?: string; vendor?: string } = {
    description: "Intel(R) UHD Graphics 620",
    vendor: "intel",
  },
): GPU {
  const adapter = { features: new Set(features), limits, info } as unknown as GPUAdapter;
  return { requestAdapter: async () => adapter } as unknown as GPU;
}

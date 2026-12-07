export const SUPPORTED_FORMAT_VERSION = 1;
export const EMBEDDING = {
  model: "Xenova/multilingual-e5-small",
  dtype: "q8",
  dim: 384,
  textRule: "v1",
  remoteHost: "https://huggingface.co/",
} as const;
export const SEARCH = {
  semanticWeight: 0.7,
  keywordWeight: 0.3,
  minResults: 3,
  maxResults: 5,
  bodyChars: 500,
  typeListMax: 10, // 유사한 기안이 없을 때 유형별로 보여 주는 최근 기안의 수(설계 문서 7.3절)
  thresholds: { semantic: { high: 0.76, medium: 0.618 }, keyword: { high: 0.5, medium: 0.18 } }, // npm run eval:search 결과로 보정(docs/검색-적중률-측정.md 참고)
} as const;
export const SENGPT_URL: string = "https://gov.wrks.ai"; // senGPT의 접속 주소(설계 문서 16.2절, 2026-12-03 확인)
export const ADMIN = {
  sensitiveWords: ["학교폭력", "생활지도", "상담", "인사", "징계", "민원"], // 기획서 5장의 민감한 업무 영역
  picksPerGroup: 2, // 묶음마다 처음 선택하는 최근 기안의 수(기획서의 "최근 1~2건", 2026-11-30 사용자 결정)
  pageSize: 100, // 목록 화면 한 쪽의 행 수
  embedBatch: 8,
} as const;
// 초안 보조(브라우저 안의 모델). downloadMB는 2026-12-01에 잰 값이다:
// Hugging Face 저장소의 파일 크기 합계 + model_lib(wasm)의 content-length를 MB(1,000,000바이트) 단위로 올림.
export const GENERATOR = {
  modelId: "gemma-4-E2B-it-q4f16_1-MLC",
  candidates: [
    "gemma3-1b-it-q4f16_1-MLC",
    "Qwen3-1.7B-q4f16_1-MLC",
    "Qwen3.5-2B-q4f16_1-MLC",
    "gemma-4-E2B-it-q4f16_1-MLC",
    "Qwen3.5-4B-q4f16_1-MLC",
    "Qwen3-4B-q4f16_1-MLC",
    "Ministral-3-3B-Instruct-2512-BF16-q4f16_1-MLC",
    "MiniCPM5-2B-q4f16_1-MLC",
    "LFM2.5-1.2B-Instruct-q4f16_1-MLC",
  ],
  downloadMB: {
    "gemma3-1b-it-q4f16_1-MLC": 609,
    "Qwen3-1.7B-q4f16_1-MLC": 991,
    "Qwen3.5-2B-q4f16_1-MLC": 1090,
    "gemma-4-E2B-it-q4f16_1-MLC": 2831,
    "Qwen3.5-4B-q4f16_1-MLC": 2390,
    "Qwen3-4B-q4f16_1-MLC": 2279,
    "Ministral-3-3B-Instruct-2512-BF16-q4f16_1-MLC": 1946,
    "MiniCPM5-2B-q4f16_1-MLC": 1426,
    "LFM2.5-1.2B-Instruct-q4f16_1-MLC": 663,
  } as Record<string, number>,
  defaultOn: false,
  weightsHost: "https://huggingface.co/",
  libHost: "https://raw.githubusercontent.com/",
  maxEdits: 8,
  maxReplaceChars: 40,
  maxTokens: 512,
  timeLimitMs: 30_000,
  minDecodeTokensPerSec: 4,
} as const;

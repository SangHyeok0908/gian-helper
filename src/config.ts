export const SUPPORTED_FORMAT_VERSION = 1;
export const EMBEDDING = { model: "Xenova/multilingual-e5-small", dtype: "q8", dim: 384, textRule: "v1", remoteHost: "https://huggingface.co/" } as const;
export const SEARCH = {
  semanticWeight: 0.7, keywordWeight: 0.3, minResults: 3, maxResults: 5, bodyChars: 500,
  typeListMax: 10, // 유사한 기안이 없을 때 유형별로 보여 주는 최근 기안의 수(설계 문서 7.3절)
  thresholds: { semantic: { high: 0.76, medium: 0.618 }, keyword: { high: 0.50, medium: 0.18 } }, // npm run eval:search 결과로 보정(README 참고)
} as const;
export const SENGPT_URL = "";
export const ADMIN = {
  sensitiveWords: ["학교폭력", "생활지도", "상담", "인사", "징계", "민원"], // 기획서 5장의 민감한 업무 영역
  picksPerGroup: 2, // 묶음마다 처음 선택하는 최근 기안의 수(기획서의 "최근 1~2건", 2026-11-30 사용자 결정)
  pageSize: 100, // 목록 화면 한 쪽의 행 수
  embedBatch: 8,
} as const;

export const SUPPORTED_FORMAT_VERSION = 1;
export const EMBEDDING = { model: "Xenova/multilingual-e5-small", dtype: "q8", dim: 384, textRule: "v1", remoteHost: "https://huggingface.co/" } as const;
export const SEARCH = {
  semanticWeight: 0.7, keywordWeight: 0.3, minResults: 3, maxResults: 5, bodyChars: 500,
  typeListMax: 10, // 유사한 기안이 없을 때 유형별로 보여 주는 최근 기안의 수(설계 문서 7.3절)
  thresholds: { semantic: { high: 0.76, medium: 0.618 }, keyword: { high: 0.50, medium: 0.18 } }, // npm run eval:search 결과로 보정(README 참고)
} as const;
export const SENGPT_URL = "";

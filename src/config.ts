export const SUPPORTED_FORMAT_VERSION = 1;
export const EMBEDDING = { model: "Xenova/multilingual-e5-small", dtype: "q8", dim: 384, textRule: "v1", remoteHost: "https://huggingface.co/" } as const;
export const SEARCH = {
  semanticWeight: 0.7, keywordWeight: 0.3, minResults: 3, maxResults: 5, bodyChars: 500,
  thresholds: { semantic: { high: 0.70, medium: 0.60 }, keyword: { high: 0.60, medium: 0.30 } }, // 초깃값. Task 14에서 보정
} as const;
export const SENGPT_URL = "";

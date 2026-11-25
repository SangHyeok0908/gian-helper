import { EMBEDDING, SEARCH, SUPPORTED_FORMAT_VERSION } from "./config";
test("설정 상수", () => {
  expect(SUPPORTED_FORMAT_VERSION).toBe(1);
  expect(EMBEDDING.model).toBe("Xenova/multilingual-e5-small");
  expect(EMBEDDING.dim).toBe(384);
  expect(SEARCH.semanticWeight + SEARCH.keywordWeight).toBeCloseTo(1);
});

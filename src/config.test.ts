import { EMBEDDING, GENERATOR, SEARCH, SUPPORTED_FORMAT_VERSION } from "./config";
test("설정 상수", () => {
  expect(SUPPORTED_FORMAT_VERSION).toBe(1);
  expect(EMBEDDING.model).toBe("Xenova/multilingual-e5-small");
  expect(EMBEDDING.dim).toBe(384);
  expect(SEARCH.semanticWeight + SEARCH.keywordWeight).toBeCloseTo(1);
});
it("기본 모델은 후보 가운데 하나이고 용량을 알고 있다", () => {
  expect(GENERATOR.candidates).toContain(GENERATOR.modelId);
  for (const id of GENERATOR.candidates) expect(GENERATOR.downloadMB[id]).toBeGreaterThan(0);
});

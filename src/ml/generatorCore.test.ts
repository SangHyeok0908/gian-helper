import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import { expect, it } from "vitest";
import { GENERATOR } from "../config";
import { EDITS_JSON_SCHEMA } from "../core/edits";
import { generationRequest, modelAppConfig, needsShaderF16 } from "./generatorCore";

it("후보 3개만 남기고 주소의 앞부분을 바꾼다", () => {
  const c = modelAppConfig(prebuiltAppConfig, GENERATOR.candidates, {
    weightsHost: "https://mirror.test/",
    libHost: "https://libs.test/",
  });
  expect(c.model_list.map((m) => m.model_id)).toEqual([...GENERATOR.candidates]);
  expect(c.model_list[0].model).toBe("https://mirror.test/mlc-ai/gemma3-1b-it-q4f16_1-MLC");
  expect(
    c.model_list[0].model_lib.startsWith("https://libs.test/mlc-ai/binary-mlc-llm-libs/"),
  ).toBe(true);
});
it("목록에 없는 id는 RangeError", () =>
  expect(() => modelAppConfig(prebuiltAppConfig, ["없는-모델"], GENERATOR)).toThrow(RangeError));
it("q4f16만 shader-f16이 필요하다", () => {
  expect(needsShaderF16("gemma3-1b-it-q4f16_1-MLC")).toBe(true);
  expect(needsShaderF16("Qwen3-1.7B-q4f32_1-MLC")).toBe(false);
});
it("Qwen3 계열에만 생각 단계를 끈다", () => {
  const m = { system: "s", user: "u" };
  expect(generationRequest("Qwen3-1.7B-q4f16_1-MLC", m, 512).extra_body).toEqual({
    enable_thinking: false,
  });
  expect(generationRequest("gemma3-1b-it-q4f16_1-MLC", m, 512).extra_body).toBeUndefined();
  expect(generationRequest("gemma3-1b-it-q4f16_1-MLC", m, 512)).toMatchObject({
    temperature: 0,
    seed: 0,
    max_tokens: 512,
    stream: false,
    response_format: { type: "json_object", schema: EDITS_JSON_SCHEMA },
    messages: [
      { role: "system", content: "s" },
      { role: "user", content: "u" },
    ],
  });
});

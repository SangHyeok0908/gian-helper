// 모델이 돌려줄 JSON의 모양(WebLLM의 response_format에 그대로 넘긴다).
export const EDITS_JSON_SCHEMA = JSON.stringify({
  type: "object", additionalProperties: false, required: ["edits"],
  properties: { edits: { type: "array", items: { type: "object", additionalProperties: false, required: ["find", "replace"],
    properties: { find: { type: "string" }, replace: { type: "string" } } } } },
});

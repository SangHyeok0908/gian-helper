import type { AppConfig, ChatCompletionRequestNonStreaming } from "@mlc-ai/web-llm";
import { EDITS_JSON_SCHEMA } from "../core/edits";
import type { ChatMessages } from "../core/prompt";

export type { ChatMessages };

const DEFAULT_WEIGHTS_HOST = "https://huggingface.co/";
const DEFAULT_LIB_HOST = "https://raw.githubusercontent.com/";

function swapPrefix(url: string, from: string, to: string): string {
  return url.startsWith(from) ? to + url.slice(from.length) : url;
}

/** 내장 목록에서 ids만 그 순서로 골라 복사하고, 가중치·라이브러리 주소의 앞부분을 바꾼다. */
export function modelAppConfig(
  prebuilt: AppConfig,
  ids: readonly string[],
  hosts: { weightsHost: string; libHost: string },
): AppConfig {
  const model_list = ids.map((id) => {
    const rec = prebuilt.model_list.find((m) => m.model_id === id);
    if (!rec) throw new RangeError(`모델 목록에 없는 id: ${id}`);
    return {
      ...rec,
      model: swapPrefix(rec.model, DEFAULT_WEIGHTS_HOST, hosts.weightsHost),
      model_lib: swapPrefix(rec.model_lib, DEFAULT_LIB_HOST, hosts.libHost),
    };
  });
  return { ...prebuilt, model_list };
}

export function needsShaderF16(modelId: string): boolean {
  return /q\d+f16/.test(modelId);
}

export function generationRequest(
  modelId: string,
  messages: ChatMessages,
  maxTokens: number,
): ChatCompletionRequestNonStreaming {
  return {
    stream: false,
    temperature: 0,
    seed: 0,
    max_tokens: maxTokens,
    response_format: { type: "json_object", schema: EDITS_JSON_SCHEMA },
    messages: [
      { role: "system", content: messages.system },
      { role: "user", content: messages.user },
    ],
    ...(modelId.startsWith("Qwen3") ? { extra_body: { enable_thinking: false } } : {}),
  };
}

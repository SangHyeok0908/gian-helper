import type { Capability } from "../ml/capability";
import { getSetting, setSetting } from "./teacherDb";

export interface GeneratorSettings {
  capability: Capability | null;
  autoReplace: boolean | null;
  offered: boolean;
}
export const DEFAULT_GENERATOR_SETTINGS: GeneratorSettings = {
  capability: null,
  autoReplace: null,
  offered: false,
};

const KEY = "generator";

// 저장된 값이 없거나 읽지 못하면 기본값을 돌려준다.
export async function loadGeneratorSettings(): Promise<GeneratorSettings> {
  try {
    const saved = await getSetting<Partial<GeneratorSettings>>(KEY);
    return { ...DEFAULT_GENERATOR_SETTINGS, ...saved };
  } catch {
    return { ...DEFAULT_GENERATOR_SETTINGS };
  }
}

// 저장 순서가 뒤바뀌지 않도록 쓰기를 한 줄로 세운다.
let queue: Promise<unknown> = Promise.resolve();
export function saveGeneratorSettings(patch: Partial<GeneratorSettings>): Promise<void> {
  const next = queue.then(async () => {
    const current = await loadGeneratorSettings();
    await setSetting(KEY, { ...current, ...patch });
  });
  queue = next.catch(() => undefined);
  return next;
}

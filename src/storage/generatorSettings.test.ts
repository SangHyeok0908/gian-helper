import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_GENERATOR_SETTINGS,
  loadGeneratorSettings,
  saveGeneratorSettings,
} from "./generatorSettings";

beforeEach(async () => {
  await deleteDB("gian-helper");
});

describe("generatorSettings", () => {
  it("저장된 값이 없으면 기본값을 돌려준다", async () => {
    expect(await loadGeneratorSettings()).toEqual(DEFAULT_GENERATOR_SETTINGS);
    expect(DEFAULT_GENERATOR_SETTINGS).toEqual({
      capability: null,
      autoReplace: null,
      offered: false,
    });
  });

  it("일부만 저장해도 나머지는 유지한다", async () => {
    const capability = {
      status: "ready" as const,
      modelId: "m",
      checkedAt: "2026-12-01T00:00:00Z",
      decodeTokensPerSec: 6,
    };
    await saveGeneratorSettings({ capability });
    await saveGeneratorSettings({ autoReplace: true });
    await saveGeneratorSettings({ offered: true });
    expect(await loadGeneratorSettings()).toEqual({ capability, autoReplace: true, offered: true });
  });

  it("동시에 저장해도 서로 덮어쓰지 않는다", async () => {
    await Promise.all([
      saveGeneratorSettings({ autoReplace: false }),
      saveGeneratorSettings({ offered: true }),
    ]);
    expect(await loadGeneratorSettings()).toMatchObject({ autoReplace: false, offered: true });
  });
});

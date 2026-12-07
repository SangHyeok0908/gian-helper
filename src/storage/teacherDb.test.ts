import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DataFile, DocType, GianDocument } from "../core/types";
import {
  appendUsage,
  exportUsage,
  getSetting,
  loadData,
  replaceData,
  setSetting,
} from "./teacherDb";

const embedding = {
  model: "m",
  dtype: "q8",
  dim: 2,
  encoding: "base64-float32le" as const,
  textRule: "r",
};

function doc(id: string): GianDocument {
  return {
    id,
    title: `title ${id}`,
    body: null,
    fields: [],
    schoolYear: 2026,
    typeId: "t1",
    vector: "",
  };
}
function docType(id: string): DocType {
  return { id, name: id, template: { title: "t", body: [], fields: [] } };
}
function file(dataVersion: string, ids: string[], typeIds: string[]): DataFile {
  return {
    format: "gian-data",
    formatVersion: 1,
    dataVersion,
    school: "가상고등학교",
    createdAt: "2026-11-01T00:00:00Z",
    embedding,
    docTypes: typeIds.map(docType),
    documents: ids.map(doc),
  };
}

const fileA = file("2026-11", ["d-0002", "d-0001"], ["z-type", "a-type"]);
const fileB = file("2027-03", ["x-1"], ["b-type"]);

beforeEach(async () => {
  await deleteDB("gian-helper");
});

describe("teacherDb", () => {
  it("returns null before any data file is stored", async () => {
    expect(await loadData()).toBeNull();
  });

  it("replaces data while keeping usage records and settings", async () => {
    expect(await loadData()).toBeNull();
    await replaceData(fileA);
    await appendUsage({
      type: "feedback",
      at: "2026-11-25T00:00:00Z",
      docId: "d-0001",
      helpful: true,
    });
    await setSetting("keep", 1);
    await replaceData(fileB);
    const loaded = (await loadData())!;
    expect(loaded.documents.map((d) => d.id)).toEqual(["x-1"]);
    expect(loaded.docTypes.map((t) => t.id)).toEqual(["b-type"]);
    expect(loaded.meta).toMatchObject({
      dataVersion: "2027-03",
      docCount: 1,
      school: "가상고등학교",
    });
    expect(await exportUsage()).toHaveLength(1);
    expect(await getSetting("keep")).toBe(1);
  });

  it("keeps documents and doc types in data-file order and stamps loadedAt", async () => {
    const before = Date.now();
    await replaceData(fileA);
    const loaded = (await loadData())!;
    expect(loaded.documents.map((d) => d.id)).toEqual(["d-0002", "d-0001"]);
    expect(loaded.docTypes.map((t) => t.id)).toEqual(["z-type", "a-type"]);
    expect(loaded.meta.docCount).toBe(2);
    expect(loaded.meta.embedding).toEqual(embedding);
    expect(loaded.meta.createdAt).toBe("2026-11-01T00:00:00Z");
    const t = Date.parse(loaded.meta.loadedAt);
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t).toBeLessThanOrEqual(Date.now());
  });

  it("leaves the previous data intact when replaceData fails", async () => {
    await replaceData(fileA);
    const bad = {
      ...fileB,
      documents: [doc("ok"), { ...doc("bad"), fn: () => 1 } as unknown as GianDocument],
    };
    await expect(replaceData(bad)).rejects.toThrow();
    const loaded = (await loadData())!;
    expect(loaded.documents.map((d) => d.id)).toEqual(["d-0002", "d-0001"]);
    expect(loaded.meta.dataVersion).toBe("2026-11");
  });

  it("exports usage events in insertion order", async () => {
    await appendUsage({
      type: "search",
      at: "2026-11-25T00:00:03Z",
      mode: "keyword",
      resultCount: 0,
      topLevel: "none",
    });
    await appendUsage({
      type: "copy",
      at: "2026-11-25T00:00:01Z",
      kind: "body",
      missing: 0,
      leftover: 0,
      elapsedMs: null,
    });
    await appendUsage({ type: "feedback", at: "2026-11-25T00:00:02Z", docId: "d", helpful: false });
    expect((await exportUsage()).map((e) => e.type)).toEqual(["search", "copy", "feedback"]);
  });

  it("stores and overwrites settings; missing key is undefined", async () => {
    expect(await getSetting("x")).toBeUndefined();
    await setSetting("x", { a: 1 });
    expect(await getSetting("x")).toEqual({ a: 1 });
    await setSetting("x", { a: 2 });
    expect(await getSetting("x")).toEqual({ a: 2 });
  });

  it("rejects with the underlying error when the database cannot be opened", async () => {
    const spy = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    await expect(loadData()).rejects.toThrow("denied");
    spy.mockRestore();
  });
});

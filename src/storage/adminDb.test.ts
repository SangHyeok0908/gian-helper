import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { openDB } from "idb";
import { beforeEach, describe, expect, it } from "vitest";
import type { RegisterRow, WorkDoc } from "../core/admin/types";
import type { DataFile } from "../core/types";
import {
  allocateDocIds,
  clearAdmin,
  defaultAdminSettings,
  deleteDoc,
  importSnapshot,
  loadAdmin,
  putDoc,
  putDocTypes,
  putRows,
  putSettings,
} from "./adminDb";
import { loadData, replaceData } from "./teacherDb";

function doc(id: string): WorkDoc {
  return {
    id,
    origin: "manual",
    schoolYear: 2026,
    title: id,
    body: null,
    fields: [],
    masks: [],
    dismissed: [],
    piiCleared: [],
    reviewed: false,
  };
}
function row(docNumber: string, order: number): RegisterRow {
  return {
    docNumber,
    title: docNumber,
    producedOn: "2026-03-02",
    schoolYear: 2026,
    cols: {} as RegisterRow["cols"],
    selected: false,
    order,
  };
}
const empty = () => ({ rows: [], docs: [], docTypes: [], settings: defaultAdminSettings() });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe("adminDb", () => {
  it("starts empty with default settings", async () => {
    expect(await loadAdmin()).toEqual(empty());
  });

  it("allocates ids after the larger of the counter and known ids, never reusing deleted ones", async () => {
    expect(await allocateDocIds(2, ["d-0036"])).toEqual(["d-0037", "d-0038"]);
    await putDoc(doc("d-0037"));
    await deleteDoc("d-0037");
    expect(await allocateDocIds(1, [])).toEqual(["d-0039"]);
    expect((await loadAdmin()).settings.lastDocSerial).toBe(39);
  });

  it("returns rows in order and keeps rows not passed to putRows", async () => {
    await putRows([row("N-2", 1), row("N-1", 0)]);
    await putRows([row("N-3", 2)]);
    expect((await loadAdmin()).rows.map((r) => r.docNumber)).toEqual(["N-1", "N-2", "N-3"]);
  });

  it("replaces doc types entirely and stores settings", async () => {
    const t = (id: string) => ({ id, name: id, template: { title: "t", body: [], fields: [] } });
    await putDocTypes([t("a"), t("b")]);
    await putDocTypes([t("c")]);
    const s = { ...defaultAdminSettings(), school: "가상고", lastDocSerial: 5 };
    await putSettings(s);
    const snap = await loadAdmin();
    expect(snap.docTypes.map((x) => x.id)).toEqual(["c"]);
    expect(snap.settings).toEqual(s);
  });

  it("clearAdmin empties all stores and leaves the teacher database alone", async () => {
    const data: DataFile = {
      format: "gian-data",
      formatVersion: 1,
      dataVersion: "v1",
      school: "가상고",
      createdAt: "2026-11-01T00:00:00Z",
      embedding: { model: "m", dtype: "q8", dim: 2, encoding: "base64-float32le", textRule: "r" },
      docTypes: [],
      documents: [],
    };
    await replaceData(data);
    await putRows([row("N-1", 0)]);
    await putDoc(doc("d-0001"));
    await allocateDocIds(1, []);
    await clearAdmin();
    // Only the id counter is kept, so a later round never reuses an id.
    expect(await loadAdmin()).toEqual({
      ...empty(),
      settings: { ...defaultAdminSettings(), lastDocSerial: 1 },
    });
    expect((await loadData())?.meta.dataVersion).toBe("v1");
  });

  it("allocateDocIds after clearAdmin continues past the largest id issued or stored before", async () => {
    await allocateDocIds(2, []);
    await putDoc(doc("d-0040"));
    await putSettings({ ...defaultAdminSettings(), school: "가상고", lastDocSerial: 2 });
    expect(await clearAdmin()).toBe(40);
    expect((await loadAdmin()).settings).toEqual({ ...defaultAdminSettings(), lastDocSerial: 40 });
    expect(await allocateDocIds(1, [])).toEqual(["d-0041"]);
  });

  it("erases a name list stored by an earlier version and keeps the other settings", async () => {
    const legacy = {
      ...defaultAdminSettings(),
      names: ["김가상"],
      school: "가상고",
      lastDocSerial: 2,
    };
    await putSettings(legacy);
    const kept = { ...defaultAdminSettings(), school: "가상고", lastDocSerial: 2 };
    expect((await loadAdmin()).settings).toEqual(kept);
    const db = await openDB("gian-helper-admin");
    expect(await db.get("settings", "settings")).toEqual(kept);
    db.close();
  });

  it("importSnapshot writes docs, removals, doc types and settings together", async () => {
    const t = (id: string) => ({ id, name: id, template: { title: "t", body: [], fields: [] } });
    await putDoc(doc("d-0001"));
    await putDocTypes([t("old")]);
    const settings = { ...defaultAdminSettings(), school: "가상고", lastDocSerial: 37 };
    await importSnapshot({
      docs: [
        { ...doc("d-0037"), title: "moved" },
        { ...doc("d-0001"), origin: "imported" },
      ],
      deleteIds: ["d-0001"],
      docTypes: [t("new")],
      settings,
    });
    const snap = await loadAdmin();
    expect(snap.docs.map((d) => [d.id, d.origin, d.title])).toEqual([
      ["d-0001", "imported", "d-0001"],
      ["d-0037", "manual", "moved"],
    ]);
    expect(snap.docTypes.map((x) => x.id)).toEqual(["new"]);
    expect(snap.settings).toEqual(settings);
  });

  it("importSnapshot leaves nothing written when one write fails", async () => {
    const t = (id: string) => ({ id, name: id, template: { title: "t", body: [], fields: [] } });
    await putDoc(doc("d-0001"));
    await putDocTypes([t("old")]);
    const uncloneable = { ...doc("d-0003"), extra: () => undefined } as unknown as WorkDoc;
    await expect(
      importSnapshot({
        docs: [doc("d-0002"), uncloneable],
        deleteIds: ["d-0001"],
        docTypes: [t("new")],
        settings: { ...defaultAdminSettings(), school: "가상고" },
      }),
    ).rejects.toThrow();
    const snap = await loadAdmin();
    expect(snap.docs.map((d) => d.id)).toEqual(["d-0001"]);
    expect(snap.docTypes.map((x) => x.id)).toEqual(["old"]);
    expect(snap.settings).toEqual(defaultAdminSettings());
  });
});

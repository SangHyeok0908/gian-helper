import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb";
import { ADMIN } from "../config";
import { formatDocId, maxDocSerial } from "../core/admin/exportDoc";
import type { AdminSettings, RegisterRow, WorkDoc } from "../core/admin/types";
import type { DocType } from "../core/types";

export type { AdminSettings };
export interface AdminSnapshot {
  rows: RegisterRow[];
  docs: WorkDoc[];
  docTypes: DocType[];
  settings: AdminSettings;
}

// Separate from the teacher database ("gian-helper") so clearing one never touches the other.
const DB_NAME = "gian-helper-admin";
const SETTINGS_KEY = "settings";
const STORES = ["rows", "docs", "docTypes", "settings"] as const;

export function defaultAdminSettings(): AdminSettings {
  return {
    sensitiveWords: [...ADMIN.sensitiveWords],
    school: "",
    dataVersion: "",
    lastDocSerial: 0,
  };
}

function open(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore("rows", { keyPath: "docNumber" });
      db.createObjectStore("docs", { keyPath: "id" });
      db.createObjectStore("docTypes"); // keyed by position
      db.createObjectStore("settings");
    },
  });
}

// The connection is closed after every call so that nothing keeps the database locked.
async function withDb<T>(fn: (db: IDBPDatabase) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

type WriteTx = IDBPTransaction<unknown, string[], "readwrite">;

// Runs the writes in one transaction; any failure aborts it so nothing is half-written. `fn` yields its requests
// one at a time, so if issuing one throws (an uncloneable value) the requests issued before it are still known
// and are aborted with the rest instead of committing.
function write(
  stores: (typeof STORES)[number][],
  fn: (tx: WriteTx) => Iterable<Promise<unknown>>,
): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(stores, "readwrite");
    const writes: Promise<unknown>[] = [];
    try {
      for (const w of fn(tx)) writes.push(w);
      await Promise.all(writes);
      await tx.done;
    } catch (e) {
      writes.forEach((w) => w.catch(() => undefined));
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      await tx.done.catch(() => undefined);
      throw e;
    }
  });
}

export async function loadAdmin(): Promise<AdminSnapshot> {
  const snapshot = await readAdmin();
  // An earlier version kept a 이름 목록 in the settings. Nothing reads it now, so it is erased instead of staying on this PC.
  if (!("names" in snapshot.settings)) return snapshot;
  const { names: _removed, ...settings } = snapshot.settings as AdminSettings & { names: unknown };
  await putSettings(settings);
  return { ...snapshot, settings };
}

function readAdmin(): Promise<AdminSnapshot> {
  return withDb(async (db) => {
    const tx = db.transaction([...STORES], "readonly");
    const [rows, docs, docTypes, settings] = await Promise.all([
      tx.objectStore("rows").getAll() as Promise<RegisterRow[]>,
      tx.objectStore("docs").getAll() as Promise<WorkDoc[]>,
      tx.objectStore("docTypes").getAll() as Promise<DocType[]>,
      tx.objectStore("settings").get(SETTINGS_KEY) as Promise<AdminSettings | undefined>,
    ]);
    rows.sort((a, b) => a.order - b.order);
    return { rows, docs, docTypes, settings: settings ?? defaultAdminSettings() };
  });
}

export function putRows(rows: RegisterRow[]): Promise<void> {
  return write(["rows"], function* (tx) {
    for (const r of rows) yield tx.objectStore("rows").put(r);
  });
}

export function putDoc(doc: WorkDoc): Promise<void> {
  return write(["docs"], (tx) => [tx.objectStore("docs").put(doc)]);
}

export function deleteDoc(id: string): Promise<void> {
  return write(["docs"], (tx) => [tx.objectStore("docs").delete(id)]);
}

export function putDocTypes(types: DocType[]): Promise<void> {
  return write(["docTypes"], function* (tx) {
    const store = tx.objectStore("docTypes");
    yield store.clear();
    for (const [i, t] of types.entries()) yield store.put(t, i);
  });
}

export function putSettings(s: AdminSettings): Promise<void> {
  return write(["settings"], (tx) => [tx.objectStore("settings").put(s, SETTINGS_KEY)]);
}

// Ids continue after the larger of the stored counter and the known ids, so a deleted doc's id is never reused.
export function allocateDocIds(count: number, knownIds: string[]): Promise<string[]> {
  return withDb(async (db) => {
    const tx = db.transaction("settings", "readwrite");
    try {
      const store = tx.objectStore("settings");
      const settings =
        ((await store.get(SETTINGS_KEY)) as AdminSettings | undefined) ?? defaultAdminSettings();
      const start = Math.max(settings.lastDocSerial, maxDocSerial(knownIds));
      const ids = Array.from({ length: count }, (_, i) => formatDocId(start + i + 1));
      await store.put({ ...settings, lastDocSerial: start + count }, SETTINGS_KEY);
      await tx.done;
      return ids;
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      await tx.done.catch(() => undefined);
      throw e;
    }
  });
}

export interface ImportSnapshot {
  docs: WorkDoc[];
  deleteIds?: string[];
  docTypes: DocType[];
  settings: AdminSettings;
}

// One transaction for everything a data-file import changes: removals first, then docs, doc types and settings.
export function importSnapshot({
  docs,
  deleteIds = [],
  docTypes,
  settings,
}: ImportSnapshot): Promise<void> {
  return write(["docs", "docTypes", "settings"], function* (tx) {
    const docStore = tx.objectStore("docs");
    const typeStore = tx.objectStore("docTypes");
    for (const id of deleteIds) yield docStore.delete(id);
    for (const d of docs) yield docStore.put(d);
    yield typeStore.clear();
    for (const [i, t] of docTypes.entries()) yield typeStore.put(t, i);
    yield tx.objectStore("settings").put(settings, SETTINGS_KEY);
  });
}

// Wipes everything but the id counter, which is not sensitive: a later round that starts from scratch must not reuse
// an id that usage logs may still point at. Returns the counter it kept.
export function clearAdmin(): Promise<number> {
  return withDb(async (db) => {
    const tx = db.transaction([...STORES], "readwrite");
    try {
      const settings = (await tx.objectStore("settings").get(SETTINGS_KEY)) as
        AdminSettings | undefined;
      const ids = (await tx.objectStore("docs").getAllKeys()) as string[];
      const lastDocSerial = Math.max(settings?.lastDocSerial ?? 0, maxDocSerial(ids));
      await Promise.all(STORES.map((s) => tx.objectStore(s).clear()));
      await tx
        .objectStore("settings")
        .put({ ...defaultAdminSettings(), lastDocSerial }, SETTINGS_KEY);
      await tx.done;
      return lastDocSerial;
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      await tx.done.catch(() => undefined);
      throw e;
    }
  });
}

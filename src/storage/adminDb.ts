import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb";
import { ADMIN } from "../config";
import { formatDocId, maxDocSerial } from "../core/admin/exportDoc";
import type { AdminSettings, RegisterRow, WorkDoc } from "../core/admin/types";
import type { DocType } from "../core/types";

export type { AdminSettings };
export interface AdminSnapshot { rows: RegisterRow[]; docs: WorkDoc[]; docTypes: DocType[]; settings: AdminSettings }

// Separate from the teacher database ("gian-helper") so clearing one never touches the other.
const DB_NAME = "gian-helper-admin";
const SETTINGS_KEY = "settings";
const STORES = ["rows", "docs", "docTypes", "settings"] as const;

export function defaultAdminSettings(): AdminSettings {
  return { names: [], sensitiveWords: [...ADMIN.sensitiveWords], school: "", dataVersion: "", lastDocSerial: 0 };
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

// Runs the writes in one transaction; any failure aborts it so nothing is half-written.
function write(stores: (typeof STORES)[number][], fn: (tx: IDBPTransaction<unknown, string[], "readwrite">) => Promise<unknown>[]): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(stores, "readwrite");
    const writes = fn(tx);
    try {
      await Promise.all(writes);
      await tx.done;
    } catch (e) {
      writes.forEach((w) => w.catch(() => undefined));
      try { tx.abort(); } catch { /* already finished */ }
      await tx.done.catch(() => undefined);
      throw e;
    }
  });
}

export function loadAdmin(): Promise<AdminSnapshot> {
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
  return write(["rows"], (tx) => rows.map((r) => tx.objectStore("rows").put(r)));
}

export function putDoc(doc: WorkDoc): Promise<void> {
  return write(["docs"], (tx) => [tx.objectStore("docs").put(doc)]);
}

export function deleteDoc(id: string): Promise<void> {
  return write(["docs"], (tx) => [tx.objectStore("docs").delete(id)]);
}

export function putDocTypes(types: DocType[]): Promise<void> {
  return write(["docTypes"], (tx) => {
    const store = tx.objectStore("docTypes");
    return [store.clear(), ...types.map((t, i) => store.put(t, i))];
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
      const settings = ((await store.get(SETTINGS_KEY)) as AdminSettings | undefined) ?? defaultAdminSettings();
      const start = Math.max(settings.lastDocSerial, maxDocSerial(knownIds));
      const ids = Array.from({ length: count }, (_, i) => formatDocId(start + i + 1));
      await store.put({ ...settings, lastDocSerial: start + count }, SETTINGS_KEY);
      await tx.done;
      return ids;
    } catch (e) {
      try { tx.abort(); } catch { /* already finished */ }
      await tx.done.catch(() => undefined);
      throw e;
    }
  });
}

export function clearAdmin(): Promise<void> {
  return write([...STORES], (tx) => STORES.map((s) => tx.objectStore(s).clear()));
}

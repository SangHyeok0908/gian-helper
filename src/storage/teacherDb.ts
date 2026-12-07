import { openDB, type IDBPDatabase } from "idb";
import type { DataFile, DocType, EmbeddingInfo, GianDocument } from "../core/types";
import type { UsageEvent } from "../core/usage";

export interface Meta {
  dataVersion: string;
  school: string;
  createdAt: string;
  embedding: EmbeddingInfo;
  docCount: number;
  loadedAt: string;
}
export interface LoadedData {
  meta: Meta;
  docTypes: DocType[];
  documents: GianDocument[];
}

const DB_NAME = "gian-helper";
const META_KEY = "meta";

// Documents and doc types are keyed by their position in the data file, so reads keep file order.
function open(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore("meta");
      db.createObjectStore("docTypes");
      db.createObjectStore("documents");
      db.createObjectStore("settings");
      db.createObjectStore("usage", { autoIncrement: true });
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

export function replaceData(data: DataFile): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "docTypes", "documents"], "readwrite");
    const writes: Promise<unknown>[] = [];
    try {
      const meta: Meta = {
        dataVersion: data.dataVersion,
        school: data.school,
        createdAt: data.createdAt,
        embedding: data.embedding,
        docCount: data.documents.length,
        loadedAt: new Date().toISOString(),
      };
      const metaStore = tx.objectStore("meta");
      const typeStore = tx.objectStore("docTypes");
      const docStore = tx.objectStore("documents");
      writes.push(metaStore.clear(), typeStore.clear(), docStore.clear());
      writes.push(metaStore.put(meta, META_KEY));
      data.docTypes.forEach((t, i) => writes.push(typeStore.put(t, i)));
      data.documents.forEach((d, i) => writes.push(docStore.put(d, i)));
      await Promise.all(writes);
      await tx.done;
    } catch (e) {
      writes.forEach((w) => w.catch(() => undefined)); // requests aborted with the transaction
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

export function loadData(): Promise<LoadedData | null> {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "docTypes", "documents"], "readonly");
    const [meta, docTypes, documents] = await Promise.all([
      tx.objectStore("meta").get(META_KEY) as Promise<Meta | undefined>,
      tx.objectStore("docTypes").getAll() as Promise<DocType[]>,
      tx.objectStore("documents").getAll() as Promise<GianDocument[]>,
    ]);
    return meta ? { meta, docTypes, documents } : null;
  });
}

export function appendUsage(e: UsageEvent): Promise<void> {
  return withDb(async (db) => {
    await db.add("usage", e);
  });
}

export function exportUsage(): Promise<UsageEvent[]> {
  return withDb((db) => db.getAll("usage") as Promise<UsageEvent[]>);
}

export function getSetting<T>(key: string): Promise<T | undefined> {
  return withDb((db) => db.get("settings", key) as Promise<T | undefined>);
}

export function setSetting<T>(key: string, value: T): Promise<void> {
  return withDb(async (db) => {
    await db.put("settings", value, key);
  });
}

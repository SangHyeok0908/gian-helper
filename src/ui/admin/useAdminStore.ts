import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ADMIN } from "../../config";
import { defaultSchool, formatDocId, maxDocSerial } from "../../core/admin/exportDoc";
import {
  decodeText,
  mergeRows,
  missingRequired,
  parseCsv,
  readRegister,
  schoolYearFromTitle,
  suggestMapping,
} from "../../core/admin/register";
import { initialPicks, type SelectionRules } from "../../core/admin/selection";
import type { AdminSettings, ColumnMapping, RegisterRow, WorkDoc } from "../../core/admin/types";
import { setBody } from "../../core/admin/workDoc";
import { parseDataFile } from "../../core/dataFile";
import type { DocType } from "../../core/types";
import { isBodyFileName, readBodyFile } from "../../input/readBodyFile";
import * as adminDb from "../../storage/adminDb";
import { defaultAdminSettings, type AdminSnapshot } from "../../storage/adminDb";
import { UNREADABLE } from "../teacher/useDataFile";

export type RegisterImport =
  | { status: "done"; message: string; errors: string[] }
  | { status: "needs-mapping"; header: string[]; suggested: ColumnMapping }
  | { status: "failed"; errors: string[] };

export interface AdminStore {
  status: "loading" | "ready" | "storage-error";
  snapshot: AdminSnapshot;
  importRegister(files: File[], mapping?: ColumnMapping): Promise<RegisterImport>;
  setSelected(docNumbers: string[], selected: boolean): Promise<void>;
  reapplySelection(): Promise<void>;
  importDataFile(file: File): Promise<string[]>;
  importBodies(files: File[]): Promise<{ message: string; problems: string[] }>;
  openRow(docNumber: string): Promise<string>;
  addManualDoc(input: { title: string; producedOn: string; docNumber?: string }): Promise<string>;
  saveDoc(doc: WorkDoc, opts?: { reviewed?: boolean }): Promise<void>;
  deleteDoc(id: string): Promise<void>;
  saveDocTypes(types: DocType[]): Promise<void>;
  saveSettings(patch: Partial<AdminSettings>): Promise<void>;
  clearAll(): Promise<void>;
}

/** An IndexedDB failure, as opposed to a problem with a file's content (which actions report as messages). */
export class StorageError extends Error {
  constructor(cause: unknown) {
    super("admin storage failed", { cause });
    this.name = "StorageError";
  }
}

const guarded =
  <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    try {
      return await fn(...args);
    } catch (e) {
      throw new StorageError(e);
    }
  };
const db = {
  loadAdmin: guarded(adminDb.loadAdmin),
  putRows: guarded(adminDb.putRows),
  putDoc: guarded(adminDb.putDoc),
  deleteDoc: guarded(adminDb.deleteDoc),
  putDocTypes: guarded(adminDb.putDocTypes),
  putSettings: guarded(adminDb.putSettings),
  allocateDocIds: guarded(adminDb.allocateDocIds),
  importSnapshot: guarded(adminDb.importSnapshot),
  clearAdmin: guarded(adminDb.clearAdmin),
};

const MSG = {
  headerMismatch: "함께 불러온 파일들의 열 이름이 서로 다릅니다. 파일을 하나씩 불러와 주세요.",
  emptyFile: "열 이름이 없는 빈 파일입니다.",
  unreadableCsv: "파일을 읽을 수 없습니다. 문서등록대장 CSV 파일인지 확인해 주세요.",
  notListed:
    "목록에 없는 기안입니다. 문서등록대장을 먼저 불러오거나 기안 직접 추가로 만든 뒤 검수 화면에서 넣어 주세요.",
  hasBody: "이미 본문이 있습니다. 바꾸려면 검수 화면에서 넣어 주세요.",
  imported: "불러온 기안은 본문을 바꿀 수 없습니다.",
  replaceTypes: "기본 서식을 불러온 파일의 것으로 바꿉니다. 계속할까요?",
};

const emptySnapshot = (): AdminSnapshot => ({
  rows: [],
  docs: [],
  docTypes: [],
  settings: defaultAdminSettings(),
});
const sameHeader = (a: string[], b: string[]) =>
  a.length === b.length && a.every((h, i) => h.trim() === b[i].trim());
const upsert = (docs: WorkDoc[], doc: WorkDoc) =>
  docs.some((d) => d.id === doc.id) ? docs.map((d) => (d.id === doc.id ? doc : d)) : [...docs, doc];

function registerDoc(row: RegisterRow, id: string): WorkDoc {
  return {
    id,
    origin: "register",
    title: row.title,
    body: null,
    fields: [],
    masks: [],
    dismissed: [],
    docNumber: row.docNumber,
    producedOn: row.producedOn,
    schoolYear: row.schoolYear,
    linkType: row.cols["연계유형"] || undefined,
    piiCleared: [],
    reviewed: false,
  };
}

export function useAdminStore(): AdminStore {
  const [status, setStatus] = useState<AdminStore["status"]>("loading");
  const [snapshot, setSnapshot] = useState<AdminSnapshot>(emptySnapshot);
  // Actions read and write `current` so that one queued action sees the result of the one before it.
  const current = useRef<AdminSnapshot>(snapshot);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const actions = useMemo(() => {
    const commit = (patch: Partial<AdminSnapshot>) => {
      current.current = { ...current.current, ...patch };
      setSnapshot(current.current);
    };
    // Every action runs after the previous one has finished, so two clicks never interleave their writes.
    const serial =
      <A extends unknown[], T>(fn: (...args: A) => Promise<T>) =>
      (...args: A): Promise<T> => {
        const run = queue.current.then(() => fn(...args));
        queue.current = run.catch(() => undefined);
        return run;
      };
    const rules = (): SelectionRules => ({
      sensitiveWords: current.current.settings.sensitiveWords,
      picksPerGroup: ADMIN.picksPerGroup,
    });

    // allocateDocIds also advances the stored counter; mirror it so a later putSettings does not roll it back.
    async function allocateId(): Promise<string> {
      const [id] = await db.allocateDocIds(
        1,
        current.current.docs.map((d) => d.id),
      );
      const settings = current.current.settings;
      commit({
        settings: {
          ...settings,
          lastDocSerial: Math.max(settings.lastDocSerial, maxDocSerial([id])),
        },
      });
      return id;
    }

    async function putDoc(doc: WorkDoc): Promise<void> {
      await db.putDoc(doc);
      commit({ docs: upsert(current.current.docs, doc) });
    }

    async function openRow(docNumber: string): Promise<string> {
      const existing = current.current.docs.find((d) => d.docNumber === docNumber);
      if (existing) return existing.id;
      const row = current.current.rows.find((r) => r.docNumber === docNumber);
      if (!row) throw new Error(`no register row ${docNumber}`);
      const doc = registerDoc(row, await allocateId());
      await putDoc(doc);
      return doc.id;
    }

    async function importRegister(files: File[], mapping?: ColumnMapping): Promise<RegisterImport> {
      const records: string[][][] = [];
      const unreadable: string[] = [];
      for (const file of files) {
        try {
          records.push(parseCsv(decodeText(new Uint8Array(await file.arrayBuffer()))));
        } catch {
          unreadable.push(`${file.name}: ${MSG.unreadableCsv}`);
        }
      }
      if (unreadable.length > 0) return { status: "failed", errors: unreadable };
      const empty = files.filter((_, i) => records[i].length === 0);
      if (empty.length > 0)
        return { status: "failed", errors: empty.map((f) => `${f.name}: ${MSG.emptyFile}`) };
      const header = records[0][0];
      if (records.some((r) => !sameHeader(r[0], header)))
        return { status: "failed", errors: [MSG.headerMismatch] };
      const used = mapping ?? suggestMapping(header);
      if (missingRequired(used).length > 0)
        return { status: "needs-mapping", header, suggested: suggestMapping(header) };

      const read = records.map((r) => readRegister(r, used));
      const errors = read.flatMap((r, i) =>
        files.length > 1 ? r.errors.map((e) => `${files[i].name} ${e}`) : r.errors,
      );
      const cur = current.current;
      const merged = mergeRows(
        cur.rows,
        read.flatMap((r) => r.rows),
      );
      // Only the new rows get the initial selection; rows already in the list keep what the admin chose.
      const picks = initialPicks(merged.rows, rules());
      const added = merged.added.map((r) => ({ ...r, selected: picks.has(r.docNumber) }));
      await db.putRows(added);
      let settings = cur.settings;
      const school = settings.school ? null : defaultSchool(merged.rows.map((r) => r.docNumber));
      if (school) {
        settings = { ...settings, school };
        await db.putSettings(settings);
      }
      commit({ rows: [...cur.rows, ...added], settings });
      const skipped =
        merged.duplicates > 0 ? ` 이미 있던 기안 ${merged.duplicates}건은 건너뛰었습니다.` : "";
      return {
        status: "done",
        message: `기안 ${added.length}건을 목록에 추가했습니다.${skipped}`,
        errors,
      };
    }

    async function setSelected(docNumbers: string[], selected: boolean): Promise<void> {
      const targets = new Set(docNumbers);
      const changed = current.current.rows
        .filter((r) => targets.has(r.docNumber) && r.selected !== selected)
        .map((r) => ({ ...r, selected }));
      if (changed.length === 0) return;
      await db.putRows(changed);
      const byNumber = new Map(changed.map((r) => [r.docNumber, r]));
      commit({ rows: current.current.rows.map((r) => byNumber.get(r.docNumber) ?? r) });
    }

    async function reapplySelection(): Promise<void> {
      const picks = initialPicks(current.current.rows, rules());
      const rows = current.current.rows.map((r) => ({ ...r, selected: picks.has(r.docNumber) }));
      await db.putRows(rows);
      commit({ rows });
    }

    async function importDataFile(file: File): Promise<string[]> {
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        return [UNREADABLE];
      }
      const result = parseDataFile(json);
      if (!result.ok) return [...new Set(result.errors.map((e) => e.message))];
      const data = result.data;
      const cur = current.current;
      if (cur.docTypes.length > 0 && !window.confirm(MSG.replaceTypes)) return [];
      const imported: WorkDoc[] = data.documents.map((d) => ({
        id: d.id,
        origin: "imported",
        docNumber: d.docNumber,
        producedOn: d.producedOn,
        schoolYear: d.schoolYear,
        department: d.department,
        typeId: d.typeId,
        title: d.title,
        body: d.body,
        fields: d.fields,
        masks: d.masks ?? [],
        dismissed: [],
        piiCleared: [],
        reviewed: true,
        vector: d.vector,
      }));
      // A file document replaces an earlier imported one with its id, but never a register or manual work doc:
      // that doc moves to a fresh id issued after every id in use or in the file.
      const fileIds = new Set(imported.map((d) => d.id));
      let serial = Math.max(
        cur.settings.lastDocSerial,
        maxDocSerial(cur.docs.map((d) => d.id)),
        maxDocSerial(fileIds),
      );
      const moved = new Map(
        cur.docs
          .filter((d) => fileIds.has(d.id) && d.origin !== "imported")
          .map((d) => [d.id, { ...d, id: formatDocId(++serial) }]),
      );
      const settings: AdminSettings = {
        ...cur.settings,
        school: data.school,
        dataVersion: data.dataVersion,
        importedEmbedding: data.embedding,
        lastDocSerial: serial,
      };
      await db.importSnapshot({
        docs: [...moved.values(), ...imported],
        deleteIds: [...moved.keys()],
        docTypes: data.docTypes,
        settings,
      });
      const kept = cur.docs.map((d) => moved.get(d.id) ?? d).filter((d) => !fileIds.has(d.id));
      commit({ docs: [...kept, ...imported], docTypes: data.docTypes, settings });
      return [];
    }

    async function importBodies(files: File[]): Promise<{ message: string; problems: string[] }> {
      const others = files.filter((f) => !isBodyFileName(f.name)).length;
      const problems: string[] = [];
      let placed = 0;
      for (const file of files.filter((f) => isBodyFileName(f.name))) {
        const problem = (reason: string) => problems.push(`${file.name}: ${reason}`);
        const read = await readBodyFile(file);
        if (!read.ok) {
          problem(read.message);
          continue;
        }
        const { docNumber } = read;
        let doc =
          docNumber === null
            ? undefined
            : current.current.docs.find((d) => d.docNumber === docNumber);
        if (
          !doc &&
          docNumber !== null &&
          current.current.rows.some((r) => r.docNumber === docNumber)
        ) {
          const id = await openRow(docNumber);
          doc = current.current.docs.find((d) => d.id === id);
        }
        if (!doc) {
          problem(MSG.notListed);
          continue;
        }
        if (doc.origin === "imported") {
          problem(MSG.imported);
          continue;
        }
        if (doc.body !== null) {
          problem(MSG.hasBody);
          continue;
        }
        const edited = setBody(doc, read.body);
        if (!edited.ok) {
          problem(edited.message);
          continue;
        }
        await putDoc({ ...edited.doc, reviewed: false });
        placed++;
      }
      const skipped =
        others > 0 ? ` 본문 파일이 아닌 ${others}개(.hox, .pdf 등)는 건너뛰었습니다.` : "";
      return { message: `본문 ${placed}건을 넣었습니다.${skipped}`, problems };
    }

    async function addManualDoc(input: {
      title: string;
      producedOn: string;
      docNumber?: string;
    }): Promise<string> {
      const title = input.title.trim();
      const schoolYear = schoolYearFromTitle(title, input.producedOn);
      if (title === "" || Number.isNaN(schoolYear))
        throw new Error("manual doc needs a title and a readable date");
      const doc: WorkDoc = {
        id: await allocateId(),
        origin: "manual",
        title,
        body: null,
        fields: [],
        masks: [],
        dismissed: [],
        docNumber: input.docNumber?.trim() || undefined,
        producedOn: input.producedOn,
        schoolYear,
        piiCleared: [],
        reviewed: false,
      };
      await putDoc(doc);
      return doc.id;
    }

    // Any save without the flag clears 검수 완료, so an edit after review is never exported unchecked.
    const saveDoc = (doc: WorkDoc, opts?: { reviewed?: boolean }) =>
      putDoc({ ...doc, reviewed: opts?.reviewed ?? false });

    async function deleteDoc(id: string): Promise<void> {
      await db.deleteDoc(id);
      commit({ docs: current.current.docs.filter((d) => d.id !== id) });
    }

    async function saveDocTypes(types: DocType[]): Promise<void> {
      await db.putDocTypes(types);
      commit({ docTypes: types });
    }

    async function saveSettings(patch: Partial<AdminSettings>): Promise<void> {
      const settings = { ...current.current.settings, ...patch };
      await db.putSettings(settings);
      commit({ settings });
    }

    // The stored id counter survives the clear; mirror it so a later putSettings does not roll it back.
    async function clearAll(): Promise<void> {
      const lastDocSerial = await db.clearAdmin();
      commit({ ...emptySnapshot(), settings: { ...defaultAdminSettings(), lastDocSerial } });
    }

    return {
      importRegister: serial(importRegister),
      setSelected: serial(setSelected),
      reapplySelection: serial(reapplySelection),
      importDataFile: serial(importDataFile),
      importBodies: serial(importBodies),
      openRow: serial(openRow),
      addManualDoc: serial(addManualDoc),
      saveDoc: serial(saveDoc),
      deleteDoc: serial(deleteDoc),
      saveDocTypes: serial(saveDocTypes),
      saveSettings: serial(saveSettings),
      clearAll: serial(clearAll),
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Queued like an action, so nothing runs against the empty snapshot before the stored one arrives.
    const load = queue.current
      .then(() => db.loadAdmin())
      .then(
        (stored) => {
          if (cancelled) return;
          current.current = {
            ...stored,
            settings: { ...defaultAdminSettings(), ...stored.settings },
          };
          setSnapshot(current.current);
          setStatus("ready");
        },
        () => {
          if (!cancelled) setStatus("storage-error");
        },
      );
    queue.current = load;
    return () => {
      cancelled = true;
    };
  }, []);

  return useMemo(() => ({ status, snapshot, ...actions }), [status, snapshot, actions]);
}

export const AdminContext = createContext<AdminStore | null>(null);

export function useAdmin(): AdminStore {
  const store = useContext(AdminContext);
  if (!store) throw new Error("useAdmin must be used inside AdminContext");
  return store;
}

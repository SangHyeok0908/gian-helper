import { useCallback, useMemo, useRef, useState } from "react";
import { schoolYearOf } from "../../core/schoolYear";
import { buildIndex, rankDocuments, type SearchOutcome } from "../../core/search/rank";
import { normalize } from "../../core/search/keyword";
import { initialValues } from "../../core/substitute";
import type { DocType, GianDocument } from "../../core/types";
import type { EmbedderClient } from "../../ml/embedderClient";
import { appendUsage } from "../../storage/teacherDb";
import type { AppData } from "./useDataFile";

export type Selected = { kind: "doc"; doc: GianDocument } | { kind: "template"; type: DocType } | null;
export interface WriteSession {
  query: string; outcome: SearchOutcome | null; searchedAt: number | null; selected: Selected;
  values: Record<string, string>; subjectConfirmed: boolean; schoolYear: number;
  setQuery(q: string): void; search(): Promise<void>; select(docId: string): void; selectTemplate(typeId: string): void;
  setValue(key: string, value: string): void; confirmSubject(): void; setSchoolYear(y: number): void;
}

const fieldsOf = (s: Selected) => (s === null ? [] : s.kind === "doc" ? s.doc.fields : s.type.template.fields);

export function useWriteSession(data: AppData, embedder: EmbedderClient, now: () => Date = () => new Date()): WriteSession {
  const { documents, docTypes } = data.loaded;
  const index = useMemo(() => buildIndex(documents, data.vectorsUsable), [documents, data.vectorsUsable]);
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [searchedAt, setSearchedAt] = useState<number | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [subjectConfirmed, setSubjectConfirmed] = useState(false);
  const [schoolYear, setSchoolYear] = useState(() => schoolYearOf(now()));
  const latestSearch = useRef(0);

  const choose = useCallback((next: Selected) => {
    setSelected(next);
    setValues(initialValues(fieldsOf(next)));
    setSubjectConfirmed(false);
    setSchoolYear(schoolYearOf(now()));
  }, [now]);

  const search = useCallback(async () => {
    if (normalize(query) === "") return;
    const run = ++latestSearch.current;
    let queryVector: Float32Array | null = null;
    if (data.vectorsUsable && embedder.getState().status === "ready") {
      try {
        queryVector = await embedder.embedQuery(query);
      } catch {
        queryVector = null;
      }
    }
    if (run !== latestSearch.current) return;
    const result = rankDocuments({ query, queryVector, index });
    setOutcome(result);
    setSearchedAt(now().getTime());
    const first = result.hits[0] && documents.find((d) => d.id === result.hits[0].docId);
    choose(first ? { kind: "doc", doc: first } : null);
    void appendUsage({ type: "search", at: now().toISOString(), mode: result.mode, resultCount: result.hits.length, topLevel: result.hits[0]?.level ?? "none" }).catch(() => undefined);
  }, [query, data.vectorsUsable, embedder, index, documents, now, choose]);

  const select = useCallback((docId: string) => {
    const doc = documents.find((d) => d.id === docId);
    if (doc) choose({ kind: "doc", doc });
  }, [documents, choose]);

  const selectTemplate = useCallback((typeId: string) => {
    const type = docTypes.find((t) => t.id === typeId);
    if (type) choose({ kind: "template", type });
  }, [docTypes, choose]);

  const setValue = useCallback((key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (fieldsOf(selected).some((f) => f.key === key && f.kind === "subject")) setSubjectConfirmed(true);
  }, [selected]);

  const confirmSubject = useCallback(() => setSubjectConfirmed(true), []);

  return { query, outcome, searchedAt, selected, values, subjectConfirmed, schoolYear, setQuery, search, select, selectTemplate, setValue, confirmSubject, setSchoolYear };
}

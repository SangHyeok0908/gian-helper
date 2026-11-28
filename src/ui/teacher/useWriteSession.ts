import { useCallback, useMemo, useRef, useState } from "react";
import { schoolYearOf } from "../../core/schoolYear";
import { buildIndex, rankDocuments, type SearchOutcome } from "../../core/search/rank";
import { normalize } from "../../core/search/keyword";
import { bodyToHtml, bodyToPlain } from "../../core/clipboardFormat";
import { buildSenGptPrompt } from "../../core/prompt";
import { review, summarize, tablesToRecheck, type Finding } from "../../core/review";
import { initialValues, substitute, type Source, type SubstituteResult } from "../../core/substitute";
import type { DocType, Draft, GianDocument } from "../../core/types";
import type { UsageEvent } from "../../core/usage";
import type { EmbedderClient } from "../../ml/embedderClient";
import { appendUsage } from "../../storage/teacherDb";
import { SEARCH } from "../../config";
import { recentOfType } from "../../core/search/byType";
import type { AppData } from "./useDataFile";

export type Selected = { kind: "doc"; doc: GianDocument } | { kind: "template"; type: DocType } | null;
export interface WriteSession {
  query: string; outcome: SearchOutcome | null; searchedAt: number | null; selected: Selected;
  /** Changes every time a document or template is chosen (even the same one again). */
  selectionKey: number;
  values: Record<string, string>; subjectConfirmed: boolean; schoolYear: number;
  setQuery(q: string): void; search(): Promise<void>; select(docId: string): void; selectTemplate(typeId: string): void;
  /** The type chosen after a search found nothing, and that type's most recent documents (spec 7.3). */
  pickedType: string | null; typeDocs: GianDocument[]; pickType(typeId: string): void;
  draft: Draft | null; result: SubstituteResult | null; findings: Finding[]; notice: string | null;
  /** Body indices of tables to mark "check the amounts and quantities". */
  recheckTables: number[];
  feedbackSent: boolean;
  makeDraft(): void; editDraft(next: Draft): void; copyBody(): Promise<void>; copyPrompt(): Promise<void>; sendFeedback(helpful: boolean): void;
  setValue(key: string, value: string): void; confirmSubject(): void; setSchoolYear(y: number): void;
}

const COPY_FAILED = "복사하지 못했습니다. 초안을 직접 선택하여 복사해 주세요.";

function record(event: UsageEvent): void {
  try {
    void appendUsage(event).catch(() => undefined);
  } catch {
    // Usage records are best-effort; they must never break the screen.
  }
}

interface Built { draft: Draft; result: SubstituteResult; docId: string; feedbackSent: boolean }

const fieldsOf = (s: Selected) => (s === null ? [] : s.kind === "doc" ? s.doc.fields : s.type.template.fields);

export function useWriteSession(data: AppData, embedder: EmbedderClient, now: () => Date = () => new Date()): WriteSession {
  const { documents, docTypes } = data.loaded;
  const index = useMemo(() => buildIndex(documents, data.vectorsUsable), [documents, data.vectorsUsable]);
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [searchedAt, setSearchedAt] = useState<number | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const [selectionKey, setSelectionKey] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [subjectConfirmed, setSubjectConfirmed] = useState(false);
  const [schoolYear, setSchoolYear] = useState(() => schoolYearOf(now()));
  const [built, setBuilt] = useState<Built | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickedType, setPickedType] = useState<string | null>(null);
  const latestSearch = useRef(0);

  const choose = useCallback((next: Selected) => {
    setSelected(next);
    setSelectionKey((k) => k + 1);
    const start = initialValues(fieldsOf(next));
    // A template's subject ("○○ 행사") is a placeholder, not a past value: start it empty so the draft shows [확인 필요].
    if (next?.kind === "template") for (const f of fieldsOf(next)) if (f.kind === "subject") start[f.key] = "";
    setValues(start);
    setSubjectConfirmed(false);
    setSchoolYear(schoolYearOf(now()));
    setBuilt(null);
    setNotice(null);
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
    setPickedType(null);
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

  const pickType = useCallback((typeId: string) => {
    if (!docTypes.some((t) => t.id === typeId)) return;
    setPickedType(typeId);
    selectTemplate(typeId);
    record({ type: "typePick", at: now().toISOString(), typeId });
  }, [docTypes, selectTemplate, now]);

  const typeDocs = useMemo(() => (pickedType === null ? [] : recentOfType(documents, pickedType, SEARCH.typeListMax)), [documents, pickedType]);

  const setValue = useCallback((key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (fieldsOf(selected).some((f) => f.key === key && f.kind === "subject")) setSubjectConfirmed(true);
  }, [selected]);

  const confirmSubject = useCallback(() => setSubjectConfirmed(true), []);

  // Highlight ranges are always derived from the current draft text; they are never stored.
  const findings = useMemo(() => (built ? review(built.draft, built.result.leftovers, built.result.accepted, built.result.staleNumbers) : []), [built]);
  const recheckTables = useMemo(() => (built ? tablesToRecheck(built.draft, built.result.staleNumbers) : []), [built]);

  const makeDraft = useCallback(() => {
    if (selected === null) return;
    let source: Source;
    let docId: string;
    let typeId: string;
    if (selected.kind === "doc") {
      const { doc } = selected;
      if (doc.body === null) return;
      source = { title: doc.title, body: doc.body, fields: doc.fields, schoolYear: doc.schoolYear };
      docId = doc.id;
      typeId = doc.typeId;
    } else {
      source = selected.type.template;
      typeId = selected.type.id;
      docId = `template:${typeId}`;
    }
    const result = substitute(source, { values, subjectConfirmed, schoolYear });
    const counts = summarize(review(result.draft, result.leftovers, result.accepted, result.staleNumbers));
    setBuilt({ draft: result.draft, result, docId, feedbackSent: false });
    setNotice(null);
    record({ type: "draft", at: now().toISOString(), docId, typeId, ...counts, autoApplied: 0, autoDiscarded: 0 });
  }, [selected, values, subjectConfirmed, schoolYear, now]);

  const editDraft = useCallback((next: Draft) => {
    setBuilt((b) => (b ? { ...b, draft: next } : b));
    setNotice(null); // a copy notice describes the draft as it was copied
  }, []);

  const recordCopy = useCallback((kind: "body" | "prompt") => {
    const elapsedMs = searchedAt === null ? null : now().getTime() - searchedAt;
    record({ type: "copy", at: now().toISOString(), kind, ...summarize(findings), elapsedMs });
  }, [searchedAt, findings, now]);

  const copyBody = useCallback(async () => {
    if (!built) return;
    try {
      const item = new ClipboardItem({
        "text/html": new Blob([bodyToHtml(built.draft.body)], { type: "text/html" }),
        "text/plain": new Blob([bodyToPlain(built.draft.body)], { type: "text/plain" }),
      });
      await navigator.clipboard.write([item]);
    } catch {
      setNotice(COPY_FAILED);
      return;
    }
    const { missing, leftover } = summarize(findings);
    setNotice(missing + leftover > 0 ? `확인이 필요한 부분이 ${missing + leftover}곳 남아 있습니다` : "본문을 복사했습니다");
    recordCopy("body");
  }, [built, findings, recordCopy]);

  const copyPrompt = useCallback(async () => {
    if (!built) return;
    const { oldSubject, newSubject, subjectChanged } = built.result;
    try {
      await navigator.clipboard.writeText(buildSenGptPrompt({ request: query, oldSubject, newSubject, subjectChanged, draft: built.draft }));
    } catch {
      setNotice(COPY_FAILED);
      return;
    }
    setNotice("프롬프트를 복사했습니다. senGPT에 붙여 넣어 주세요.");
    recordCopy("prompt");
  }, [built, query, recordCopy]);

  const sendFeedback = useCallback((helpful: boolean) => {
    if (!built || built.feedbackSent) return;
    setBuilt({ ...built, feedbackSent: true });
    record({ type: "feedback", at: now().toISOString(), docId: built.docId, helpful });
  }, [built, now]);

  return { draft: built?.draft ?? null, result: built?.result ?? null, findings, recheckTables, notice, feedbackSent: built?.feedbackSent ?? false,
    makeDraft, editDraft, copyBody, copyPrompt, sendFeedback, query, outcome, searchedAt, selected, selectionKey, pickedType, typeDocs, pickType, values, subjectConfirmed, schoolYear, setQuery, search, select, selectTemplate, setValue, confirmSubject, setSchoolYear };
}

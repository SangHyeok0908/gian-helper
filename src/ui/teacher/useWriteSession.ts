import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { schoolYearOf } from "../../core/schoolYear";
import { buildIndex, rankDocuments, type SearchOutcome } from "../../core/search/rank";
import { normalize } from "../../core/search/keyword";
import { bodyToHtml, bodyToPlain } from "../../core/clipboardFormat";
import {
  applyEdits,
  autoReplaceTopic,
  liveEdits,
  parseEdits,
  revertEdit,
  type AppliedEdit,
} from "../../core/edits";
import { buildEditMessages, buildSenGptPrompt } from "../../core/prompt";
import { review, summarize, tablesToRecheck, type Finding } from "../../core/review";
import {
  initialValues,
  substitute,
  type Source,
  type SubstituteResult,
} from "../../core/substitute";
import type { DocType, Draft, GianDocument } from "../../core/types";
import type { UsageEvent } from "../../core/usage";
import type { EmbedderClient } from "../../ml/embedderClient";
import type { GeneratorClient } from "../../ml/generatorClient";
import { appendUsage } from "../../storage/teacherDb";
import { SEARCH } from "../../config";
import { recentOfType } from "../../core/search/byType";
import type { AppData } from "./useDataFile";
import type { GeneratorView } from "./useGenerator";

export type AutoStatus = "off" | "waiting-engine" | "running" | "done" | "none" | "stopped";
export type Selected =
  { kind: "doc"; doc: GianDocument } | { kind: "template"; type: DocType } | null;
export interface WriteSession {
  query: string;
  outcome: SearchOutcome | null;
  searchedAt: number | null;
  selected: Selected;
  /** Changes every time a document or template is chosen (even the same one again). */
  selectionKey: number;
  values: Record<string, string>;
  subjectConfirmed: boolean;
  schoolYear: number;
  setQuery(q: string): void;
  search(): Promise<void>;
  select(docId: string): void;
  selectTemplate(typeId: string): void;
  /** The type chosen after a search found nothing, and that type's most recent documents (spec 7.3). */
  pickedType: string | null;
  typeDocs: GianDocument[];
  pickType(typeId: string): void;
  draft: Draft | null;
  result: SubstituteResult | null;
  findings: Finding[];
  notice: string | null;
  /** Body indices of tables to mark "check the amounts and quantities". */
  recheckTables: number[];
  feedbackSent: boolean;
  makeDraft(): void;
  editDraft(next: Draft): void;
  copyBody(): Promise<void>;
  copyPrompt(): Promise<void>;
  sendFeedback(helpful: boolean): void;
  setValue(key: string, value: string): void;
  confirmSubject(): void;
  setSchoolYear(y: number): void;
  /** Auto-replace by the in-browser model. `applied` holds only the edits still present in the draft. */
  auto: { status: AutoStatus; applied: AppliedEdit[] };
  stopAuto(): void;
  revertAuto(id: number): void;
}

const COPY_FAILED = "복사하지 못했습니다. 초안을 직접 선택하여 복사해 주세요.";

function record(event: UsageEvent): void {
  try {
    void appendUsage(event).catch(() => undefined);
  } catch {
    // Usage records are best-effort; they must never break the screen.
  }
}

interface Built {
  draft: Draft;
  result: SubstituteResult;
  docId: string;
  feedbackSent: boolean;
  auto: { status: AutoStatus; applied: AppliedEdit[] };
}
type DraftEvent = Extract<UsageEvent, { type: "draft" }>;
/** The draft event of an auto-replace run that has not ended yet; it is recorded exactly once. */
interface PendingRun {
  run: number;
  event: Omit<DraftEvent, "autoApplied" | "autoDiscarded">;
  client: GeneratorClient;
}

const fieldsOf = (s: Selected) =>
  s === null ? [] : s.kind === "doc" ? s.doc.fields : s.type.template.fields;

export function useWriteSession(
  data: AppData,
  embedder: EmbedderClient,
  now: () => Date = () => new Date(),
  generator: GeneratorView | null = null,
): WriteSession {
  const { documents, docTypes } = data.loaded;
  const index = useMemo(
    () => buildIndex(documents, data.vectorsUsable),
    [documents, data.vectorsUsable],
  );
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [searchedAt, setSearchedAt] = useState<number | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const [selectionKey, setSelectionKey] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [subjectConfirmed, setSubjectConfirmed] = useState(false);
  const [schoolYear, setSchoolYear] = useState(() => schoolYearOf(now()));
  const [built, setBuiltState] = useState<Built | null>(null);
  // The draft as it is right now, so a late auto-replace result is checked against the teacher's latest edits.
  const builtRef = useRef<Built | null>(null);
  const setBuilt = useCallback((next: Built | null) => {
    builtRef.current = next;
    setBuiltState(next);
  }, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickedType, setPickedType] = useState<string | null>(null);
  const latestSearch = useRef(0);
  const latestAuto = useRef(0);
  const pendingRun = useRef<PendingRun | null>(null);

  /** Ends the pending run (if any) by recording its draft event once with the given counts. */
  const settleRun = useCallback((autoApplied: number, autoDiscarded: number) => {
    const pending = pendingRun.current;
    if (!pending) return null;
    pendingRun.current = null;
    record({ ...pending.event, autoApplied, autoDiscarded });
    return pending;
  }, []);

  /**
   * A new draft or selection supersedes the running auto-replace: its late result is dropped, and its generation is
   * interrupted so it does not eat the next run's time limit (the Worker serves one generation at a time).
   */
  const supersedeRun = useCallback(() => {
    latestAuto.current++;
    settleRun(0, 0)?.client.interrupt();
  }, [settleRun]);

  useEffect(() => supersedeRun, [supersedeRun]);

  // A draft made while the engine was loading does not run later; once loading ends, its "preparing" line goes away.
  const engineStatus = generator?.engine.status;
  useEffect(() => {
    if (engineStatus === "loading") return;
    const current = builtRef.current;
    if (current?.auto.status === "waiting-engine")
      setBuilt({ ...current, auto: { ...current.auto, status: "off" } });
  }, [engineStatus, setBuilt]);

  const choose = useCallback(
    (next: Selected) => {
      supersedeRun();
      setSelected(next);
      setSelectionKey((k) => k + 1);
      const start = initialValues(fieldsOf(next));
      // A template's subject ("○○ 행사") is a placeholder, not a past value: start it empty so the draft shows [확인 필요].
      if (next?.kind === "template")
        for (const f of fieldsOf(next)) if (f.kind === "subject") start[f.key] = "";
      setValues(start);
      setSubjectConfirmed(false);
      setSchoolYear(schoolYearOf(now()));
      setBuilt(null);
      setNotice(null);
    },
    [now, supersedeRun, setBuilt],
  );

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
    void appendUsage({
      type: "search",
      at: now().toISOString(),
      mode: result.mode,
      resultCount: result.hits.length,
      topLevel: result.hits[0]?.level ?? "none",
    }).catch(() => undefined);
  }, [query, data.vectorsUsable, embedder, index, documents, now, choose]);

  const select = useCallback(
    (docId: string) => {
      const doc = documents.find((d) => d.id === docId);
      if (doc) choose({ kind: "doc", doc });
    },
    [documents, choose],
  );

  const selectTemplate = useCallback(
    (typeId: string) => {
      const type = docTypes.find((t) => t.id === typeId);
      if (type) choose({ kind: "template", type });
    },
    [docTypes, choose],
  );

  const pickType = useCallback(
    (typeId: string) => {
      if (!docTypes.some((t) => t.id === typeId)) return;
      setPickedType(typeId);
      selectTemplate(typeId);
      record({ type: "typePick", at: now().toISOString(), typeId });
    },
    [docTypes, selectTemplate, now],
  );

  const typeDocs = useMemo(
    () => (pickedType === null ? [] : recentOfType(documents, pickedType, SEARCH.typeListMax)),
    [documents, pickedType],
  );

  const setValue = useCallback(
    (key: string, value: string) => {
      setValues((v) => ({ ...v, [key]: value }));
      if (fieldsOf(selected).some((f) => f.key === key && f.kind === "subject"))
        setSubjectConfirmed(true);
    },
    [selected],
  );

  const confirmSubject = useCallback(() => setSubjectConfirmed(true), []);

  // Highlight ranges are always derived from the current draft text; they are never stored.
  const autoApplied = useMemo(
    () => (built ? liveEdits(built.draft, built.auto.applied) : []),
    [built],
  );
  const findings = useMemo(
    () =>
      built
        ? review(
            built.draft,
            built.result.leftovers,
            built.result.accepted,
            built.result.staleNumbers,
            autoApplied,
          )
        : [],
    [built, autoApplied],
  );
  const recheckTables = useMemo(
    () => (built ? tablesToRecheck(built.draft, built.result.staleNumbers) : []),
    [built],
  );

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
    supersedeRun();
    const result = substitute(source, { values, subjectConfirmed, schoolYear });
    const counts = summarize(
      review(result.draft, result.leftovers, result.accepted, result.staleNumbers),
    );
    const event = { type: "draft" as const, at: now().toISOString(), docId, typeId, ...counts };
    setNotice(null);

    const topic =
      generator?.autoReplace === true && generator.client !== null
        ? autoReplaceTopic({
            fromTemplate: selected.kind === "template",
            hasSubjectField: source.fields.some((f) => f.kind === "subject"),
            subjectConfirmed,
            result,
            request: query,
            sourceTitle: source.title,
          })
        : null;
    const engine = generator?.engine.status;
    const status: AutoStatus =
      topic === null || engine === "failed" || engine === undefined
        ? "off"
        : engine === "ready"
          ? "running"
          : "waiting-engine";
    setBuilt({
      draft: result.draft,
      result,
      docId,
      feedbackSent: false,
      auto: { status, applied: [] },
    });
    if (status !== "running" || topic === null || !generator?.client) {
      record({ ...event, autoApplied: 0, autoDiscarded: 0 });
      return;
    }

    const client = generator.client;
    const run = latestAuto.current;
    pendingRun.current = { run, event, client };
    const messages = buildEditMessages({ request: query, ...topic, draft: result.draft });
    const finish = (outcome: { draft?: Draft; applied: AppliedEdit[]; discarded: number }) => {
      const current = builtRef.current;
      if (run !== latestAuto.current || pendingRun.current?.run !== run || current === null) return;
      const status: AutoStatus = outcome.applied.length > 0 ? "done" : "none";
      setBuilt({
        ...current,
        draft: outcome.draft ?? current.draft,
        auto: { status, applied: outcome.applied },
      });
      settleRun(outcome.applied.length, outcome.discarded);
    };
    Promise.resolve()
      .then(() => client.proposeEdits(messages))
      .then((raw) => {
        const current = builtRef.current;
        if (run !== latestAuto.current || current === null) return;
        const parsedEdits = parseEdits(raw);
        if (parsedEdits === null) return finish({ applied: [], discarded: 0 });
        // The only path by which the model changes the draft: validated edits applied to the draft as it is now.
        const out = applyEdits(current.draft, parsedEdits.edits, current.result.written);
        finish({
          draft: out.draft,
          applied: out.applied,
          discarded: out.discarded.length + parsedEdits.invalid,
        });
      })
      // timeout, worker-error, not-ready: the substituted draft stays as it is. "interrupted" after stopAuto is already settled.
      .catch(() => finish({ applied: [], discarded: 0 }));
  }, [
    selected,
    values,
    subjectConfirmed,
    schoolYear,
    now,
    generator,
    query,
    supersedeRun,
    settleRun,
    setBuilt,
  ]);

  const stopAuto = useCallback(() => {
    const current = builtRef.current;
    const pending = pendingRun.current;
    if (current === null || current.auto.status !== "running" || pending === null) return;
    latestAuto.current++;
    setBuilt({ ...current, auto: { ...current.auto, status: "stopped" } });
    settleRun(0, 0);
    pending.client.interrupt();
  }, [settleRun, setBuilt]);

  const revertAuto = useCallback(
    (id: number) => {
      const current = builtRef.current;
      if (current === null) return;
      const edit = liveEdits(current.draft, current.auto.applied).find((e) => e.id === id);
      if (!edit) return;
      const next = revertEdit(current.draft, edit);
      if (next === current.draft) return;
      setBuilt({ ...current, draft: next });
      setNotice(null);
    },
    [setBuilt],
  );

  const editDraft = useCallback(
    (next: Draft) => {
      const current = builtRef.current;
      if (current) setBuilt({ ...current, draft: next });
      setNotice(null); // a copy notice describes the draft as it was copied
    },
    [setBuilt],
  );

  const recordCopy = useCallback(
    (kind: "body" | "prompt") => {
      const elapsedMs = searchedAt === null ? null : now().getTime() - searchedAt;
      record({ type: "copy", at: now().toISOString(), kind, ...summarize(findings), elapsedMs });
    },
    [searchedAt, findings, now],
  );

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
    setNotice(
      missing + leftover > 0
        ? `확인이 필요한 부분이 ${missing + leftover}곳 남아 있습니다`
        : "본문을 복사했습니다",
    );
    recordCopy("body");
  }, [built, findings, recordCopy]);

  const copyPrompt = useCallback(async () => {
    if (!built) return;
    const { oldSubject, newSubject, subjectChanged } = built.result;
    try {
      await navigator.clipboard.writeText(
        buildSenGptPrompt({
          request: query,
          oldSubject,
          newSubject,
          subjectChanged,
          draft: built.draft,
        }),
      );
    } catch {
      setNotice(COPY_FAILED);
      return;
    }
    setNotice("프롬프트를 복사했습니다. senGPT에 붙여 넣어 주세요.");
    recordCopy("prompt");
  }, [built, query, recordCopy]);

  const sendFeedback = useCallback(
    (helpful: boolean) => {
      const current = builtRef.current;
      if (!current || current.feedbackSent) return;
      setBuilt({ ...current, feedbackSent: true });
      record({ type: "feedback", at: now().toISOString(), docId: current.docId, helpful });
    },
    [now, setBuilt],
  );

  const auto = useMemo(
    () => ({ status: built?.auto.status ?? "off", applied: autoApplied }),
    [built, autoApplied],
  );

  return {
    draft: built?.draft ?? null,
    result: built?.result ?? null,
    findings,
    recheckTables,
    notice,
    feedbackSent: built?.feedbackSent ?? false,
    auto,
    stopAuto,
    revertAuto,
    makeDraft,
    editDraft,
    copyBody,
    copyPrompt,
    sendFeedback,
    query,
    outcome,
    searchedAt,
    selected,
    selectionKey,
    pickedType,
    typeDocs,
    pickType,
    values,
    subjectConfirmed,
    schoolYear,
    setQuery,
    search,
    select,
    selectTemplate,
    setValue,
    confirmSubject,
    setSchoolYear,
  };
}

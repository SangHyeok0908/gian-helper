import { useCallback, useEffect, useRef, useState } from "react";
import { applyEdits, parseEdits } from "../../core/edits";
import { caseDraft, countTerms, type EvalCase, type EvalRow } from "../../core/evalMetrics";
import { buildEditMessages } from "../../core/prompt";
import type { GianDocument } from "../../core/types";
import type { GeneratorClient } from "../../ml/generatorClient";

export type RunPhase = "idle" | "loading" | "running" | "done" | "stopped" | "failed";
export interface RunState {
  phase: RunPhase;
  progress: number;
  index: number;
  total: number;
}
export interface Job {
  c: EvalCase;
  doc: GianDocument;
}
export interface EvalRun {
  run: RunState;
  rowsByModel: Record<string, EvalRow[]>;
  start(modelId: string, jobs: Job[]): void;
  stop(): void;
  /** 다른 후보를 고르면 앞 클라이언트를 내린다. */
  select(modelId: string | null): void;
  setWrong(modelId: string, caseId: string, editId: number, wrong: boolean): void;
}

const IDLE: RunState = { phase: "idle", progress: 0, index: 0, total: 0 };

export function useEvalRun(
  makeClient: (modelId: string) => GeneratorClient,
  now: () => number,
): EvalRun {
  const [run, setRun] = useState<RunState>(IDLE);
  const [rowsByModel, setRows] = useState<Record<string, EvalRow[]>>({});
  const client = useRef<GeneratorClient | null>(null);
  const stopped = useRef(false);
  const cancelWait = useRef<(() => void) | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const make = useRef(makeClient);
  make.current = makeClient;
  const clock = useRef(now);
  clock.current = now;

  const release = useCallback(() => {
    const c = client.current;
    client.current = null;
    if (c) void c.unload().catch(() => {});
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopped.current = true;
      cancelWait.current?.();
      release();
    };
  }, [release]);

  const update = (s: RunState) => {
    if (alive.current) setRun(s);
  };

  const waitReady = (c: GeneratorClient): Promise<"ready" | "failed" | "stopped"> =>
    new Promise((resolve) => {
      let off = () => {};
      const finish = (r: "ready" | "failed" | "stopped") => {
        off();
        cancelWait.current = null;
        resolve(r);
      };
      cancelWait.current = () => finish("stopped");
      const check = (s: { status: string; progress: number }) => {
        if (s.status === "ready") finish("ready");
        else if (s.status === "failed") finish("failed");
        else update({ phase: "loading", progress: s.progress, index: 0, total: 0 });
      };
      off = c.subscribe(check);
      if (c.getState().status === "idle" || c.getState().status === "failed") c.load();
      check(c.getState());
    });

  const start = (modelId: string, jobs: Job[]) => {
    if (busy.current) return;
    busy.current = true;
    stopped.current = false;
    void (async () => {
      try {
        if (client.current && client.current.modelId !== modelId) release();
        const c = (client.current ??= make.current(modelId));
        setRows((r) => ({ ...r, [modelId]: [] }));
        update({ phase: "loading", progress: c.getState().progress, index: 0, total: jobs.length });
        const ready = await waitReady(c);
        if (ready === "stopped") {
          release();
          update({ ...IDLE, phase: "stopped", total: jobs.length });
          return;
        }
        if (ready === "failed") {
          update({ ...IDLE, phase: "failed", total: jobs.length });
          return;
        }
        for (let k = 0; k < jobs.length; k++) {
          if (stopped.current) {
            update({ phase: "stopped", progress: 1, index: k, total: jobs.length });
            return;
          }
          update({ phase: "running", progress: 1, index: k + 1, total: jobs.length });
          const row = await measure(c, jobs[k], modelId, () => clock.current(), stopped);
          if (row === null) {
            update({ phase: "stopped", progress: 1, index: k, total: jobs.length });
            return;
          }
          if (!alive.current) return;
          setRows((r) => ({ ...r, [modelId]: [...(r[modelId] ?? []), row] }));
        }
        update({ phase: "done", progress: 1, index: jobs.length, total: jobs.length });
      } finally {
        busy.current = false;
      }
    })();
  };

  const stop = () => {
    stopped.current = true;
    client.current?.interrupt();
    cancelWait.current?.();
  };

  const select = (modelId: string | null) => {
    if (busy.current) return;
    if (client.current && client.current.modelId !== modelId) release();
  };

  const setWrong = (modelId: string, caseId: string, editId: number, wrong: boolean) => {
    setRows((r) => ({
      ...r,
      [modelId]: (r[modelId] ?? []).map((row) =>
        row.caseId !== caseId
          ? row
          : {
              ...row,
              wrongIds: wrong
                ? [...new Set([...row.wrongIds, editId])].sort((a, b) => a - b)
                : row.wrongIds.filter((id) => id !== editId),
            },
      ),
    }));
  };

  return { run, rowsByModel, start, stop, select, setWrong };
}

// null이면 사용자가 중지한 것이다.
async function measure(
  c: GeneratorClient,
  { c: ec, doc }: Job,
  modelId: string,
  now: () => number,
  stopped: { current: boolean },
): Promise<EvalRow | null> {
  const result = caseDraft(doc, ec);
  const leftoverBefore = countTerms(result.draft, ec.oldTerms);
  const messages = buildEditMessages({
    request: ec.request,
    oldSubject: result.oldSubject ?? "",
    newSubject: ec.newSubject,
    draft: result.draft,
  });
  const base = { caseId: ec.id, modelId, leftoverBefore, wrongIds: [] as number[] };
  const failed = (ms: number, error: EvalRow["error"]): EvalRow => ({
    ...base,
    leftoverAfter: leftoverBefore,
    applied: [],
    discarded: 0,
    ms,
    error,
  });
  const t0 = now();
  let raw: string;
  try {
    raw = await c.proposeEdits(messages);
  } catch (e) {
    if (stopped.current) return null;
    return failed(now() - t0, e instanceof Error && e.message === "timeout" ? "timeout" : "failed");
  }
  const ms = now() - t0;
  if (stopped.current) return null;
  const parsed = parseEdits(raw);
  if (!parsed) return failed(ms, "not-json");
  const out = applyEdits(result.draft, parsed.edits, result.written);
  return {
    ...base,
    leftoverAfter: countTerms(out.draft, ec.oldTerms),
    applied: out.applied,
    discarded: out.discarded.length + parsed.invalid,
    ms,
  };
}

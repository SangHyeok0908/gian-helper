import { GENERATOR } from "../config";
import type { AppliedEdit } from "./edits";
import { initialValues, substitute, type SubstituteResult } from "./substitute";
import type { Draft, GianDocument } from "./types";
import { getUnitText, listUnits } from "./units";

export interface EvalCase {
  id: string;
  docId: string;
  request: string;
  newSubject: string;
  values?: Record<string, string>;
  oldTerms: string[];
}
export const EVAL_SCHOOL_YEAR = 2026;
export const EVAL_MIN_CASES = 20;

/** 주제는 newSubject로 확정하고, 그 밖의 입력란은 case.values(없으면 빈 값)로 치환 초안을 만든다. */
export function caseDraft(doc: GianDocument, c: EvalCase): SubstituteResult {
  const values = initialValues(doc.fields);
  for (const f of doc.fields) {
    if (f.kind === "subject") values[f.key] = c.newSubject;
    else if (f.fill === "input") values[f.key] = c.values?.[f.key] ?? "";
  }
  return substitute(
    { title: doc.title, body: doc.body ?? [], fields: doc.fields, schoolYear: doc.schoolYear },
    { values, subjectConfirmed: true, schoolYear: EVAL_SCHOOL_YEAR },
  );
}

/** 글자 단위(제목, 문단, 표 칸)마다 겹치지 않게 센 뒤 모두 더한다. */
export function countTerms(draft: Draft, terms: string[]): number {
  let total = 0;
  for (const ref of listUnits(draft)) {
    const text = getUnitText(draft, ref);
    for (const term of terms) {
      if (term === "") continue;
      for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + term.length))
        total += 1;
    }
  }
  return total;
}

export interface EvalRow {
  caseId: string;
  modelId: string;
  leftoverBefore: number;
  leftoverAfter: number;
  applied: AppliedEdit[];
  discarded: number;
  wrongIds: number[];
  ms: number;
  error?: "timeout" | "not-json" | "failed";
}
export interface Verdict {
  cases: number;
  wrong: number;
  leftoverBefore: number;
  leftoverAfter: number;
  slowCases: number;
  checks: { enoughCases: boolean; noWrong: boolean; fewerLeftovers: boolean; withinTime: boolean };
  pass: boolean;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function judge(
  rows: EvalRow[],
  limits: { minCases: number; timeLimitMs: number } = {
    minCases: EVAL_MIN_CASES,
    timeLimitMs: GENERATOR.timeLimitMs,
  },
): Verdict {
  const wrong = sum(rows.map((r) => r.wrongIds.length));
  const leftoverBefore = sum(rows.map((r) => r.leftoverBefore));
  const leftoverAfter = sum(rows.map((r) => r.leftoverAfter));
  const slowCases = rows.filter((r) => r.error === "timeout" || r.ms > limits.timeLimitMs).length;
  const checks = {
    enoughCases: rows.length >= limits.minCases,
    noWrong: wrong === 0,
    fewerLeftovers: leftoverAfter < leftoverBefore,
    withinTime: slowCases === 0,
  };
  return {
    cases: rows.length,
    wrong,
    leftoverBefore,
    leftoverAfter,
    slowCases,
    checks,
    pass: Object.values(checks).every(Boolean),
  };
}

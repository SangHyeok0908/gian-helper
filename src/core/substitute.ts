import { fixJosa } from "./josa";
import { MISSING } from "./types";
import type { Block, Draft, Field, Loc } from "./types";
import { getUnitText, setUnitText } from "./units";

export interface DraftInput { values: Record<string, string>; subjectConfirmed: boolean; schoolYear: number }
export interface SubstituteResult {
  draft: Draft; leftovers: string[]; oldSubject: string | null; newSubject: string | null; subjectChanged: boolean;
  /** New values written into the draft that differ from the past document's (for `review`). */
  accepted: string[];
}
export type Source = { title: string; body: Block[]; fields: Field[]; schoolYear?: number };

export function initialValues(fields: Field[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const f of fields) {
    if (f.kind === "subject") values[f.key] = f.original;
    else if (f.fill === "input") values[f.key] = "";
  }
  return values;
}

function sanitize(value: string): string {
  return value.replace(/[\t\r\n]+/g, " ").trim();
}

export function substitute(source: Source, input: DraftInput): SubstituteResult {
  const leftovers = new Set<string>();
  const accepted = new Set<string>();
  const newValues = new Map<string, string>();
  let oldSubject: string | null = null;
  let newSubject: string | null = null;
  let subjectChanged = false;

  for (const f of source.fields) {
    const typed = f.kind === "schoolYear" && f.fill === "auto" ? String(input.schoolYear) : sanitize(input.values[f.key] ?? "");
    const value = typed === "" ? MISSING : typed;
    newValues.set(f.key, value);
    if (value !== f.original) {
      leftovers.add(f.original);
      if (value !== MISSING) accepted.add(value);
    }
    if (f.kind === "subject") {
      oldSubject = f.original;
      newSubject = typed === "" ? null : typed;
      subjectChanged = typed !== "" && typed !== f.original;
      if (!input.subjectConfirmed && value === f.original) leftovers.add(f.original);
    }
  }
  if (!source.fields.some((f) => f.kind === "schoolYear") && source.schoolYear !== undefined && source.schoolYear !== input.schoolYear) {
    leftovers.add(String(source.schoolYear));
  }

  // 같은 글자 단위 안에서는 start 내림차순으로 처리해야 앞쪽 위치가 밀리지 않는다.
  const spans: { loc: Loc; value: string }[] = source.fields.flatMap((f) => f.spans.map((loc) => ({ loc, value: newValues.get(f.key)! })));
  spans.sort((a, b) => b.loc.start - a.loc.start);

  let draft: Draft = { title: source.title, body: source.body };
  for (const { loc, value } of spans) {
    const text = getUnitText(draft, loc);
    const following = value === MISSING ? text.slice(loc.end) : fixJosa(value, text.slice(loc.end));
    draft = setUnitText(draft, loc, text.slice(0, loc.start) + value + following);
  }
  return { draft, leftovers: [...leftovers], oldSubject, newSubject, subjectChanged, accepted: [...accepted] };
}

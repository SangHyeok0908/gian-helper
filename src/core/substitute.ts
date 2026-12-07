import { fixJosa, leadingJosa } from "./josa";
import { numberTokens } from "./numbers";
import { MISSING } from "./types";
import type { Block, Draft, Field, Loc } from "./types";
import { getUnitText, setUnitText, unitKey } from "./units";

export interface DraftInput {
  values: Record<string, string>;
  subjectConfirmed: boolean;
  schoolYear: number;
}
export interface SubstituteResult {
  draft: Draft;
  leftovers: string[];
  oldSubject: string | null;
  newSubject: string | null;
  subjectChanged: boolean;
  /** New values written into the draft that differ from the past document's (for `review`). */
  accepted: string[];
  /**
   * Every value the teacher entered or confirmed that was written into the draft, changed or not (not [확인 필요],
   * not an unconfirmed subject left as it was). Auto-replace must not touch these.
   */
  written: string[];
  /** Numbers with 원 or 명 from changed values' originals that the new values no longer contain (spec 9.2). */
  staleNumbers: string[];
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
  const written = new Set<string>();
  const staleNumbers = new Set<string>();
  const newValues = new Map<string, string>();
  let oldSubject: string | null = null;
  let newSubject: string | null = null;
  let subjectChanged = false;

  for (const f of source.fields) {
    const typed =
      f.kind === "schoolYear" && f.fill === "auto"
        ? String(input.schoolYear)
        : sanitize(input.values[f.key] ?? "");
    const value = typed === "" ? MISSING : typed;
    newValues.set(f.key, value);
    if (value !== f.original) {
      leftovers.add(f.original);
      if (value !== MISSING) accepted.add(value);
      const kept = numberTokens(value);
      for (const n of numberTokens(f.original)) if (!kept.includes(n)) staleNumbers.add(n);
    }
    if (
      value !== MISSING &&
      !(f.kind === "subject" && !input.subjectConfirmed && value === f.original)
    )
      written.add(value);
    if (f.kind === "subject") {
      oldSubject = f.original;
      newSubject = typed === "" ? null : typed;
      subjectChanged = typed !== "" && typed !== f.original;
      if (!input.subjectConfirmed && value === f.original) leftovers.add(f.original);
    }
  }
  if (
    !source.fields.some((f) => f.kind === "schoolYear") &&
    source.schoolYear !== undefined &&
    source.schoolYear !== input.schoolYear
  ) {
    leftovers.add(String(source.schoolYear));
  }

  // 같은 글자 단위 안에서는 start 내림차순으로 처리해야 앞쪽 위치가 밀리지 않는다.
  const spans: { loc: Loc; value: string }[] = source.fields.flatMap((f) =>
    f.spans.map((loc) => ({ loc, value: newValues.get(f.key)! })),
  );
  spans.sort((a, b) => b.loc.start - a.loc.start);

  // The particle after a span is read from the original text, and fixed only when it ends before the next
  // span in the same unit: with adjacent spans the text that follows is another replaced value, not a particle.
  const original: Draft = { title: source.title, body: source.body };
  const nextStart = (loc: Loc) =>
    Math.min(
      Infinity,
      ...spans
        .filter((o) => o.loc !== loc && unitKey(o.loc) === unitKey(loc) && o.loc.start >= loc.end)
        .map((o) => o.loc.start),
    );
  let draft = original;
  for (const { loc, value } of spans) {
    const text = getUnitText(draft, loc);
    const particle =
      value === MISSING ? "" : leadingJosa(getUnitText(original, loc).slice(loc.end));
    const fixable = particle !== "" && loc.end + particle.length <= nextStart(loc);
    const following = fixable
      ? fixJosa(value, particle) + text.slice(loc.end + particle.length)
      : text.slice(loc.end);
    draft = setUnitText(draft, loc, text.slice(0, loc.start) + value + following);
  }
  return {
    draft,
    leftovers: [...leftovers],
    oldSubject,
    newSubject,
    subjectChanged,
    accepted: [...accepted],
    written: [...written],
    staleNumbers: [...staleNumbers],
  };
}

import type { AppliedEdit } from "./edits";
import { findNumbers } from "./numbers";
import { getUnitText, listUnits, unitKey } from "./units";
import { MASK_TOKENS, MISSING, type Draft, type UnitRef } from "./types";

export type FindingKind = "missing" | "leftover" | "auto";
export interface Finding {
  kind: FindingKind;
  unit: UnitRef;
  start: number;
  end: number;
  text: string;
}

const MISSING_TOKENS = [MISSING, ...Object.values(MASK_TOKENS)];

export function occurrences(text: string, needle: string): number[] {
  const found: number[] = [];
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length))
    found.push(i);
  return found;
}

type Span = { start: number; end: number };
const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
const within = (inner: Span, outer: Span) => outer.start <= inner.start && inner.end <= outer.end;

function scan(
  text: string,
  unit: UnitRef,
  leftovers: string[],
  accepted: string[],
  numbers: Set<string>,
  autoReplaces: string[],
): Finding[] {
  const make = (kind: FindingKind, s: string, start: number): Finding => ({
    kind,
    unit,
    start,
    end: start + s.length,
    text: s,
  });
  const kept: Finding[] = MISSING_TOKENS.flatMap((t) =>
    occurrences(text, t).map((i) => make("missing", t, i)),
  );
  // A past value that is part of a newly entered value ("AI 해커톤" in "겨울 AI 해커톤") is not a leftover.
  const fresh: Span[] = [...new Set(accepted)]
    .filter((s) => s !== "")
    .flatMap((s) => occurrences(text, s).map((i) => ({ start: i, end: i + s.length })));
  // Past numbers found outside any field ("7,000원 × 30명" after 대상 changed) count as leftovers too (spec 9.2).
  const staleNumbers = findNumbers(text)
    .filter((m) => numbers.has(m.text))
    .map((m) => make("leftover", m.text, m.start));
  const candidates = [...new Set(leftovers)]
    .filter((s) => s !== "")
    .flatMap((s) => occurrences(text, s).map((i) => make("leftover", s, i)))
    .concat(staleNumbers)
    .filter((c) => !fresh.some((a) => within(c, a)))
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  for (const c of candidates) if (!kept.some((k) => overlaps(k, c))) kept.push(c);
  const autos = [...new Set(autoReplaces)]
    .filter((s) => s !== "")
    .flatMap((s) => occurrences(text, s).map((i) => make("auto", s, i)))
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  for (const c of autos) if (!kept.some((k) => overlaps(k, c))) kept.push(c);
  return kept.sort((a, b) => a.start - b.start);
}

export function review(
  draft: Draft,
  leftovers: string[],
  accepted: string[] = [],
  staleNumbers: string[] = [],
  autoEdits: AppliedEdit[] = [],
): Finding[] {
  const numbers = new Set(staleNumbers);
  return listUnits(draft).flatMap((unit) => {
    const key = unitKey(unit);
    const autoReplaces = autoEdits.filter((e) => e.units.includes(key)).map((e) => e.replace);
    return scan(getUnitText(draft, unit), unit, leftovers, accepted, numbers, autoReplaces);
  });
}

/** Tables to mark "check the amounts and quantities" once any past number went stale (spec 9.2). */
export function tablesToRecheck(draft: Draft, staleNumbers: string[]): number[] {
  if (staleNumbers.length === 0) return [];
  return draft.body.flatMap((block, b) =>
    block.type === "table" &&
    block.rows.some((row) => row.some((cell) => findNumbers(cell.text).length > 0))
      ? [b]
      : [],
  );
}

export function summarize(findings: Finding[]): { missing: number; leftover: number } {
  return {
    missing: findings.filter((f) => f.kind === "missing").length,
    leftover: findings.filter((f) => f.kind === "leftover").length,
  };
}

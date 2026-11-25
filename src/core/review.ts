import { getUnitText, listUnits } from "./units";
import { MASK_TOKENS, MISSING, type Draft, type UnitRef } from "./types";

export type FindingKind = "missing" | "leftover";
export interface Finding { kind: FindingKind; unit: UnitRef; start: number; end: number; text: string }

const MISSING_TOKENS = [MISSING, ...Object.values(MASK_TOKENS)];

function occurrences(text: string, needle: string): number[] {
  const found: number[] = [];
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) found.push(i);
  return found;
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

function scan(text: string, unit: UnitRef, leftovers: string[]): Finding[] {
  const make = (kind: FindingKind, s: string, start: number): Finding => ({ kind, unit, start, end: start + s.length, text: s });
  const kept: Finding[] = MISSING_TOKENS.flatMap((t) => occurrences(text, t).map((i) => make("missing", t, i)));
  const candidates = [...new Set(leftovers)]
    .filter((s) => s !== "")
    .flatMap((s) => occurrences(text, s).map((i) => make("leftover", s, i)))
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  for (const c of candidates) if (!kept.some((k) => overlaps(k, c))) kept.push(c);
  return kept.sort((a, b) => a.start - b.start);
}

export function review(draft: Draft, leftovers: string[]): Finding[] {
  return listUnits(draft).flatMap((unit) => scan(getUnitText(draft, unit), unit, leftovers));
}

export function summarize(findings: Finding[]): { missing: number; leftover: number } {
  return {
    missing: findings.filter((f) => f.kind === "missing").length,
    leftover: findings.filter((f) => f.kind === "leftover").length,
  };
}

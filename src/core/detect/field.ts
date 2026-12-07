import type { Block, FieldKind, Loc } from "../types";
import { getUnitText, listUnits } from "../units";

export interface FieldCandidate {
  loc: Loc;
  kind: FieldKind;
  label: string;
  text: string;
}

interface Hit {
  start: number;
  end: number;
  kind: FieldKind;
  label: string;
}

const LINE = /^\s*(?:[가-하]\.|\d+\.|[○◦·-])?\s*([가-힣A-Za-z ]{1,12}?)\s*:\s*(\S.*?)\s*$/;

function findPatterns(text: string): Hit[] {
  const hits: Hit[] = [];
  const scan = (re: RegExp, kind: FieldKind, label: string, group = 0) => {
    for (const m of text.matchAll(new RegExp(re.source, "g"))) {
      const start = m.index + m[0].indexOf(m[group]);
      hits.push({ start, end: start + m[group].length, kind, label });
    }
  };
  scan(/(\d{4})학년도/, "schoolYear", "학년도", 1);
  scan(
    /\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.(?:\s?\([월화수목금토일]\))?(?:\s?\d{1,2}:\d{2}(?:\s?~\s?\d{1,2}:\d{2})?)?/,
    "datetime",
    "일시",
  );
  scan(/\d{1,3}(?:,\d{3})+원|\d+원/, "amount", "금액");
  scan(/\d+명/, "count", "인원");
  return hits;
}

function applyLine(text: string, hits: Hit[]): Hit[] {
  const m = LINE.exec(text);
  if (!m) return hits;
  const label = m[1];
  const value = m[2];
  const vEnd = m.index + m[0].length - (m[0].length - m[0].trimEnd().length);
  const vStart = vEnd - value.length;
  const inside = (h: Hit) => h.start >= vStart && h.end <= vEnd;
  if (hits.some((h) => h.kind === "schoolYear" && inside(h))) return hits;
  const exact = hits.filter((h) => h.start === vStart && h.end === vEnd && h.kind !== "schoolYear");
  if (exact.length > 0) {
    return hits.map((h) => (h === exact[0] ? { ...h, label } : h));
  }
  return [
    ...hits.filter((h) => !(inside(h) && ["datetime", "amount", "count"].includes(h.kind))),
    { start: vStart, end: vEnd, kind: "text", label },
  ];
}

export function detectFields(content: { title: string; body: Block[] | null }): FieldCandidate[] {
  const out: FieldCandidate[] = [];
  for (const ref of listUnits(content)) {
    const text = getUnitText(content, ref);
    let hits = findPatterns(text);
    if (ref.in === "body" && !ref.cell) hits = applyLine(text, hits);
    for (const h of hits.sort((a, b) => a.start - b.start)) {
      out.push({
        loc: { ...ref, start: h.start, end: h.end },
        kind: h.kind,
        label: h.label,
        text: text.slice(h.start, h.end),
      });
    }
  }
  return out;
}

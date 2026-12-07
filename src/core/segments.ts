export interface Range {
  start: number;
  end: number;
  kind: "field" | "missing" | "leftover" | "auto";
}
export interface Segment {
  text: string;
  kind: Range["kind"] | null;
}

export function toSegments(text: string, ranges: Range[]): Segment[] {
  const segments: Segment[] = [];
  let pos = 0;
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    if (r.start > pos) segments.push({ text: text.slice(pos, r.start), kind: null });
    if (r.end > r.start) segments.push({ text: text.slice(r.start, r.end), kind: r.kind });
    pos = Math.max(pos, r.end);
  }
  if (pos < text.length) segments.push({ text: text.slice(pos), kind: null });
  return segments;
}

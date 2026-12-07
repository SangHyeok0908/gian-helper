import type { GianDocument } from "../types";

/** Documents of one type, most recent `producedOn` first; undated ones keep their file order at the end (spec 7.3). */
export function recentOfType(
  documents: GianDocument[],
  typeId: string,
  limit: number,
): GianDocument[] {
  return documents
    .filter((d) => d.typeId === typeId)
    .sort((a, b) => (b.producedOn ?? "").localeCompare(a.producedOn ?? ""))
    .slice(0, limit);
}

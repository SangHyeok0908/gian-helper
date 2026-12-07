import type { Block, Cell, TableBlock } from "./types";

export function replaceParagraph(body: Block[], block: number, text: string): Block[] {
  if (body[block]?.type !== "p") return [...body];
  const paragraphs: Block[] =
    text === "" ? [] : text.split(/\r\n|\r|\n/).map((t) => ({ type: "p", text: t }));
  return [...body.slice(0, block), ...paragraphs, ...body.slice(block + 1)];
}

export function setCellText(
  body: Block[],
  block: number,
  cell: [number, number],
  text: string,
): Block[] {
  const b = body[block];
  if (b?.type !== "table" || !b.rows[cell[0]]?.[cell[1]]) return [...body];
  const rows = b.rows.map((r, i) =>
    i === cell[0] ? r.map((c, j) => (j === cell[1] ? { ...c, text } : c)) : r,
  );
  return body.map((x, i) => (i === block ? { type: "table", rows } : x));
}

export function canEditRow(table: TableBlock, row: number): boolean {
  return table.rows.every((cells, i) => {
    if (i > row) return true;
    // Row i covers rows i .. i + rowSpan - 1; any span > 1 touching `row` blocks editing.
    return cells.every((c) => (c.rowSpan ?? 1) <= 1 || i + (c.rowSpan ?? 1) - 1 < row);
  });
}

export function insertRowAfter(body: Block[], block: number, row: number): Block[] {
  const b = body[block];
  if (b?.type !== "table" || !b.rows[row]) return [...body];
  const blank: Cell[] = b.rows[row].map((c) =>
    c.colSpan && c.colSpan > 1 ? { text: "", colSpan: c.colSpan } : { text: "" },
  );
  const rows = [...b.rows.slice(0, row + 1), blank, ...b.rows.slice(row + 1)];
  return body.map((x, i) => (i === block ? { type: "table", rows } : x));
}

export function deleteRow(body: Block[], block: number, row: number): Block[] {
  const b = body[block];
  if (b?.type !== "table" || !b.rows[row]) return [...body];
  if (b.rows.length === 1) return [...body.slice(0, block), ...body.slice(block + 1)];
  const rows = b.rows.filter((_, i) => i !== row);
  return body.map((x, i) => (i === block ? { type: "table", rows } : x));
}

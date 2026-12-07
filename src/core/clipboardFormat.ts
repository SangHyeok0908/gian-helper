import type { Block, Cell } from "./types";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// HTML collapses runs of spaces, but official documents rely on them (indentation, "붙임  …", "1부.  끝.").
// Leading spaces become &nbsp;; inside a run of two or more, all but the last become &nbsp;.
function keepSpaces(line: string): string {
  const lead = line.match(/^ */)![0].length;
  return (
    "&nbsp;".repeat(lead) +
    escapeHtml(line.slice(lead)).replace(/ {2,}/g, (run) => `${"&nbsp;".repeat(run.length - 1)} `)
  );
}

function cellHtml(c: Cell): string {
  const tag = c.header ? "th" : "td";
  const attrs =
    (c.colSpan && c.colSpan > 1 ? ` colspan="${c.colSpan}"` : "") +
    (c.rowSpan && c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : "");
  const inner = c.text
    .split(/\r\n|\r|\n/)
    .map(keepSpaces)
    .join("<br>");
  return `<${tag}${attrs}>${inner}</${tag}>`;
}

export function bodyToHtml(body: Block[]): string {
  return body
    .map((b) => {
      // An empty <p></p> disappears when pasted; &nbsp; keeps the blank line.
      if (b.type === "p") return `<p>${b.text === "" ? "&nbsp;" : keepSpaces(b.text)}</p>`;
      const rows = b.rows.map((r) => `<tr>${r.map(cellHtml).join("")}</tr>`).join("\n");
      return `<table border="1" style="border-collapse:collapse">\n${rows}\n</table>`;
    })
    .join("\n");
}

function flat(s: string): string {
  return s.replace(/\r\n|[\t\r\n]/g, " ");
}

export function bodyToPlain(body: Block[]): string {
  return body
    .map((b) =>
      b.type === "p" ? b.text : b.rows.map((r) => r.map((c) => flat(c.text)).join("\t")).join("\n"),
    )
    .join("\n");
}

function markdownRow(cells: string[]): string {
  return `| ${cells.join(" | ")} |`;
}

export function bodyToMarkdown(body: Block[]): string {
  const parts: { text: string; table: boolean }[] = [];
  for (const b of body) {
    if (b.type === "p") {
      parts.push({ text: b.text, table: false });
      continue;
    }
    const rows = b.rows.map((r) =>
      r.flatMap((c) => [
        flat(c.text).replace(/\|/g, "\\|"),
        ...Array<string>(Math.max(1, c.colSpan ?? 1) - 1).fill(""),
      ]),
    );
    const width = Math.max(0, ...rows.map((r) => r.length));
    if (width === 0) continue;
    const padded = rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]);
    const lines = [
      markdownRow(padded[0]),
      markdownRow(Array<string>(width).fill("---")),
      ...padded.slice(1).map(markdownRow),
    ];
    parts.push({ text: lines.join("\n"), table: true });
  }
  // A blank line around each table so it renders as a table; paragraphs stay one per line.
  return parts.reduce(
    (out, p, i) =>
      i === 0 ? p.text : out + (p.table || parts[i - 1].table ? "\n\n" : "\n") + p.text,
    "",
  );
}

import { strToU8, zipSync } from "fflate";
import type { Block, Cell } from "../../src/core/types";

export interface OdtSource {
  title: string;
  docNumber: string;
  body: Block[];
  footer?: { names: string[]; phone: string };
}

const MIMETYPE = "application/vnd.oasis.opendocument.text";
const BODY_BOOKMARK = "NormalField2¡본문¡본문을 입력하십시오¡T¡T";
const TITLE_BOOKMARK = "CellField64¡결재제목¡T";
const NUMBER_BOOKMARK = "CellField102¡문서번호¡F";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const spaces = (n: number): string => (n === 1 ? "<text:s/>" : `<text:s text:c="${n}"/>`);

/** Text run as K-에듀파인 writes it: leading blanks and blank runs become text:s, tabs become text:tab. */
function inline(text: string): string {
  let out = "";
  for (const part of text.split(/( +|\t)/)) {
    if (part === "") continue;
    if (part === "\t") out += "<text:tab/>";
    else if (/^ +$/.test(part))
      out +=
        out === "" ? spaces(part.length) : part.length === 1 ? " " : ` ${spaces(part.length - 1)}`;
    else out += esc(part);
  }
  return out === "" ? "" : `<text:span>${out}</text:span>`;
}

const bookmark = (kind: "start" | "end" | "point", name: string): string =>
  `<text:bookmark${kind === "point" ? "" : `-${kind}`} text:name="${name}"/>`;
const para = (inner: string): string => `<text:p>${inner}</text:p>`;

function cellXml(text: string, attrs: string, extra = ""): string {
  return `<table:table-cell${attrs} office:value-type="string">${para(inline(text) + extra)}</table:table-cell>`;
}

/** Lays out rows HTML-style: later rows omit the columns taken by an earlier rowSpan. */
function rowsXml(
  rows: Cell[][],
  extraFor: (r: number, c: number) => string = () => "",
): { header: string; rest: string; columns: number } {
  const occupied = new Set<string>();
  let columns = 0;
  const xml = rows.map((row, r) => {
    let c = 0;
    let out = "";
    const skip = () => {
      while (occupied.has(`${r},${c}`)) {
        out += "<table:covered-table-cell/>";
        c++;
      }
    };
    for (const cell of row) {
      skip();
      const cs = cell.colSpan ?? 1;
      const rs = cell.rowSpan ?? 1;
      for (let dr = 0; dr < rs; dr++)
        for (let dc = 0; dc < cs; dc++) if (dr) occupied.add(`${r + dr},${c + dc}`);
      const attrs =
        (cs > 1 ? ` table:number-columns-spanned="${cs}"` : "") +
        (rs > 1 ? ` table:number-rows-spanned="${rs}"` : "");
      out += cellXml(cell.text, attrs, extraFor(r, c));
      out += "<table:covered-table-cell/>".repeat(cs - 1);
      c += cs;
    }
    skip();
    columns = Math.max(columns, c);
    return `<table:table-row>${out}</table:table-row>`;
  });
  const headerRows = rows.length > 1 && rows[0].every((c) => c.header) ? 1 : 0;
  return {
    header: headerRows ? `<table:table-header-rows>${xml[0]}</table:table-header-rows>` : "",
    rest: xml.slice(headerRows).join(""),
    columns,
  };
}

function tableXml(
  name: string,
  rows: Cell[][],
  extraFor?: (r: number, c: number) => string,
): string {
  const { header, rest, columns } = rowsXml(rows, extraFor);
  return `<table:table table:name="${esc(name)}">${"<table:table-column/>".repeat(columns)}${header}${rest}</table:table>`;
}

const framed = (name: string, table: string): string =>
  para(
    `<draw:frame draw:name="${esc(name)}" text:anchor-type="as-char"><draw:text-box>${table}</draw:text-box></draw:frame>`,
  );

function bodyXml(body: Block[]): string {
  const lastP = body.map((b) => b.type).lastIndexOf("p");
  const firstP = body.findIndex((b) => b.type === "p");
  if (firstP < 0)
    return (
      para(bookmark("start", BODY_BOOKMARK) + bookmark("end", BODY_BOOKMARK)) +
      body.map((b, i) => tableXml(`본문표${i + 1}`, (b as { rows: Cell[][] }).rows)).join("")
    );
  return body
    .map((b, i) => {
      if (b.type === "table") return tableXml(`본문표${i + 1}`, b.rows);
      return para(
        (i === firstP ? bookmark("start", BODY_BOOKMARK) : "") +
          inline(b.text) +
          (i === lastP ? bookmark("end", BODY_BOOKMARK) : ""),
      );
    })
    .join("");
}

export function buildOdt(src: OdtSource): Uint8Array {
  const footer = src.footer ?? { names: ["박가상", "최가상"], phone: "02-0000-0000" };
  const head = framed(
    "머리",
    tableXml(
      "머리표",
      [
        [{ text: "가상 표어", colSpan: 2 }],
        [{ text: "가상고등학교", colSpan: 2 }],
        [{ text: "수신" }, { text: "내부결재" }],
        [{ text: "제목" }, { text: src.title }],
      ],
      (r, c) => (r === 3 && c === 1 ? bookmark("point", TITLE_BOOKMARK) : ""),
    ),
  );
  const foot = framed(
    "꼬리",
    tableXml(
      "꼬리표",
      [
        [{ text: "결재" }, ...footer.names.map((text) => ({ text }))],
        [{ text: "문서번호" }, { text: src.docNumber, colSpan: footer.names.length }],
        [{ text: `전화 ${footer.phone}`, colSpan: footer.names.length + 1 }],
      ],
      (r, c) => (r === 1 && c === 1 ? bookmark("point", NUMBER_BOOKMARK) : ""),
    ),
  );
  // the empty body keeps one empty paragraph holding both bookmarks
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" office:version="1.2"><office:body><office:text>${head}${bodyXml(src.body)}${foot}</office:text></office:body></office:document-content>`;
  return zipSync({ mimetype: [strToU8(MIMETYPE), { level: 0 }], "content.xml": strToU8(content) });
}

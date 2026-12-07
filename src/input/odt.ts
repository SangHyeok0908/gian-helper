import { strFromU8, unzipSync } from "fflate";
import type { Block, Cell } from "../core/types";

export interface OdtContent {
  body: Block[];
  docNumber: string | null;
}

const BODY_FIELD = "본문";
const NUMBER_FIELD = "문서번호";
const SKIPPED = new Set([
  "frame",
  "annotation",
  "note",
  "bookmark",
  "bookmark-start",
  "bookmark-end",
]);

const fieldOf = (el: Element): string | null => el.getAttribute("text:name")?.split("¡")[1] ?? null;
const attrNumber = (el: Element, name: string): number => Number(el.getAttribute(name)) || 1;
const clean = (s: string): string =>
  s.replace(/\r\n?/g, "\n").replace(/[​﻿]/g, "").replace(/ /g, " ").trimEnd();
const kids = (el: Element): Element[] => Array.from(el.children);

function parse(bytes: Uint8Array): Document {
  try {
    const xml = unzipSync(bytes)["content.xml"];
    if (!xml) throw new Error("no content.xml");
    const doc = new DOMParser().parseFromString(strFromU8(xml), "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("bad xml");
    return doc;
  } catch {
    throw new Error("odt-unreadable");
  }
}

interface Range {
  inside: boolean;
  started: boolean;
  ended: boolean;
}

/** Tables of the text boxes in one draw:frame. K-에듀파인 often stores a body table as text:p > draw:frame > draw:text-box > table:table. */
function boxedTables(frame: Element): Element[] {
  return kids(frame)
    .filter((e) => e.localName === "text-box")
    .flatMap((box) => kids(box).filter((e) => e.localName === "table"));
}

/**
 * Lines of one text:p / text:h. Text outside the body range is dropped; bookmarks move the range.
 * With `tables` on, a boxed table inside the range ends the current line and is returned in its place.
 */
function paragraphParts(el: Element, range: Range | null, tables: boolean): (string | Element)[] {
  const lines: (string | Element)[] = [];
  let line = "";
  const on = (): boolean => range === null || range.inside;
  const walk = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        if (on()) line += child.nodeValue ?? "";
        continue;
      }
      if (child.nodeType !== 1) continue;
      const e = child as Element;
      const name = e.localName;
      if (name === "s") {
        if (on()) line += " ".repeat(attrNumber(e, "text:c"));
      } else if (name === "tab") {
        if (on()) line += "\t";
      } else if (name === "line-break") {
        if (on()) {
          lines.push(line);
          line = "";
        }
      } else if (name === "bookmark-start" && range && fieldOf(e) === BODY_FIELD) {
        range.inside = true;
        range.started = true;
      } else if (name === "bookmark-end" && range && fieldOf(e) === BODY_FIELD) {
        range.inside = false;
        range.ended = true;
      } else if (name === "frame" && tables && on()) {
        const found = boxedTables(e);
        if (found.length > 0) {
          lines.push(line, ...found);
          line = "";
        }
      } else if (!SKIPPED.has(name)) walk(e);
    }
  };
  walk(el);
  lines.push(line);
  return lines.map((l) => (typeof l === "string" ? clean(l) : l)).filter((l) => l !== "");
}

function paragraphLines(el: Element, range: Range | null): string[] {
  return paragraphParts(el, range, false) as string[];
}

/** Paragraphs and nested tables inside a cell, joined as the brief says. */
function cellText(cell: Element): string {
  const parts: string[] = [];
  const walk = (el: Element): void => {
    for (const child of kids(el)) {
      const name = child.localName;
      if (name === "p" || name === "h") parts.push(...paragraphLines(child, null));
      else if (name === "table")
        parts.push(...tableRows(child).map((row) => row.map((c) => c.text).join(" ")));
      else if (!SKIPPED.has(name)) walk(child);
    }
  };
  walk(cell);
  return parts.join("\n");
}

function tableRows(table: Element): Cell[][] {
  const rows: Cell[][] = [];
  const collect = (el: Element, header: boolean): void => {
    for (const child of kids(el)) {
      const name = child.localName;
      if (name === "table-row")
        rows.push(
          kids(child)
            .filter((c) => c.localName === "table-cell")
            .map((c) => cellOf(c, header)),
        );
      else if (name === "table-header-rows") collect(child, true);
      else if (name === "table-rows" || name === "table-row-group") collect(child, header);
    }
  };
  collect(table, false);
  return rows;
}

function cellOf(cell: Element, header: boolean): Cell {
  const out: Cell = { text: cellText(cell) };
  if (header) out.header = true;
  const colSpan = attrNumber(cell, "table:number-columns-spanned");
  const rowSpan = attrNumber(cell, "table:number-rows-spanned");
  if (colSpan >= 2) out.colSpan = colSpan;
  if (rowSpan >= 2) out.rowSpan = rowSpan;
  return out;
}

function findDocNumber(doc: Document): string | null {
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    if (el.localName !== "bookmark" && el.localName !== "bookmark-start") continue;
    if (fieldOf(el) !== NUMBER_FIELD) continue;
    let para: Element | null = el;
    while (para && para.localName !== "p" && para.localName !== "h") para = para.parentElement;
    if (!para) continue;
    const text = paragraphLines(para, null).join(" ").trim();
    return text === "" ? null : text;
  }
  return null;
}

export function odtToContent(bytes: Uint8Array): OdtContent {
  const doc = parse(bytes);
  const root = Array.from(doc.getElementsByTagName("*")).find(
    (e) => e.localName === "text" && e.parentElement?.localName === "body",
  );
  if (!root) throw new Error("odt-no-body");
  const range: Range = { inside: false, started: false, ended: false };
  const body: Block[] = [];
  const walk = (el: Element): void => {
    for (const child of kids(el)) {
      const name = child.localName;
      if (name === "p" || name === "h") {
        for (const part of paragraphParts(child, range, true)) {
          body.push(
            typeof part === "string"
              ? { type: "p", text: part }
              : { type: "table", rows: tableRows(part) },
          );
        }
      } else if (name === "table") {
        if (range.inside) body.push({ type: "table", rows: tableRows(child) });
        else walk(child);
      } else if (!SKIPPED.has(name)) walk(child);
    }
  };
  walk(root);
  if (!range.started || !range.ended) throw new Error("odt-no-body");
  return { body, docNumber: findDocNumber(doc) };
}

export function docNumberFromFileName(name: string): string | null {
  return /^\((.+?) \(본문\)\) /.exec(name)?.[1] ?? null;
}

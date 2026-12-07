import { SEARCH } from "../../config";
import type { Block } from "../types";

export function flattenBody(body: Block[] | null): string {
  if (!body) return "";
  return body
    .map((b) =>
      b.type === "p" ? b.text : b.rows.map((row) => row.map((c) => c.text).join(" ")).join(" "),
    )
    .join("\n");
}

export function passageText(doc: { title: string; body: Block[] | null }): string {
  return `passage: ${doc.title}\n${flattenBody(doc.body).slice(0, SEARCH.bodyChars)}`;
}

export function queryText(query: string): string {
  return `query: ${query.trim()}`;
}

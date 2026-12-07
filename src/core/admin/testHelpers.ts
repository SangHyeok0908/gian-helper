// 시험에서만 쓰는 도우미. 앱 코드는 가져오지 않는다.
import { expect } from "vitest";
import { instructorFees } from "../../../fixtures/authoring/instructorFees";
import { rawContent } from "../../../fixtures/lib/markup";
import type { Block, Loc } from "../types";
import { getUnitText } from "../units";
import type { MarkedContent, WorkDoc } from "./types";
import { addField, type EditResult } from "./workDoc";

export const p = (text: string): Block => ({ type: "p", text });

export function work(content: { title: string; body: Block[] | null }): WorkDoc {
  return {
    ...content,
    id: "w-1",
    origin: "register",
    schoolYear: 2024,
    fields: [],
    masks: [],
    dismissed: [],
    piiCleared: [],
    reviewed: false,
  };
}

export function ok<T>(r: EditResult<T>): T {
  expect(r.ok).toBe(true);
  return (r as { ok: true; doc: T }).doc;
}

function within(unit: Pick<Loc, "in"> & Partial<Loc>, text: string, needle: string): Loc {
  const start = text.indexOf(needle);
  if (start < 0) throw new Error(`"${needle}"를 찾을 수 없습니다: ${text}`);
  return { ...unit, start, end: start + needle.length } as Loc;
}

export function locOf(doc: MarkedContent, block: number, text: string): Loc {
  return within({ in: "body", block }, getUnitText(doc, { in: "body", block }), text);
}

export function titleLoc(doc: MarkedContent, text: string): Loc {
  return within({ in: "title" }, doc.title, text);
}

export function loc(block: number, start: number, end: number): Loc {
  return { in: "body", block, start, end };
}

export const rawFee = rawContent(instructorFees[0]);

/** rawFee의 표(블록 6) 마지막 줄 마지막 칸 "230,000원"에 금액 항목을 지정한 문서 */
export const withCellField: WorkDoc = (() => {
  const cell = { in: "body", block: 6, cell: [3, 1], start: 0, end: "230,000원".length } as Loc;
  return ok(addField(work(rawFee), cell, { kind: "amount", label: "금액", fill: "input" }));
})();

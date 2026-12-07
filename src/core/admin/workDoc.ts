import { detectFields, type FieldCandidate } from "../detect/field";
import { detectPii, type PiiCandidate } from "../detect/pii";
import type { Block, Cell, Field, FieldKind, Loc, Mask, MaskCategory } from "../types";
import { getUnitText, unitKey } from "../units";
import type { MarkedContent, WorkDoc } from "./types";

export type EditResult<T> = { ok: true; doc: T } | { ok: false; message: string };
export interface FieldDef {
  kind: FieldKind;
  label: string;
  fill: "auto" | "input";
}

const MSG = {
  overlap: "이미 지정한 부분과 겹칩니다.",
  year: "학년도 항목은 연도 숫자 네 자리만 선택해 주세요.",
  subject: "주제 항목은 기안마다 하나만 지정할 수 있습니다.",
  original: "선택한 글자가 이 항목의 원래 값과 다릅니다.",
  imported: "불러온 기안은 본문과 가린 부분을 고칠 수 없습니다.",
  label: "항목 이름을 입력해 주세요.",
  badLoc: "선택한 위치를 찾을 수 없습니다.",
  noField: "항목을 찾을 수 없습니다.",
  noSpan: "항목의 위치를 찾을 수 없습니다.",
  noMask: "가린 부분을 찾을 수 없습니다.",
  noBlock: "문단이나 표를 찾을 수 없습니다.",
  notTable: "표가 아닙니다.",
} as const;

const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const done = <T>(doc: T): { ok: true; doc: T } => ({ ok: true, doc });
const isImported = (doc: MarkedContent): boolean => (doc as Partial<WorkDoc>).origin === "imported";

export function defaultFill(kind: FieldKind): "auto" | "input" {
  return kind === "schoolYear" ? "auto" : "input";
}

export function candidateKey(c: { loc: Loc; text: string }): string {
  return `${unitKey(c.loc)}:${c.loc.start}:${c.loc.end}:${c.text}`;
}

function overlaps(a: Loc, b: Loc): boolean {
  return unitKey(a) === unitKey(b) && a.start < b.end && b.start < a.end;
}

function marked(doc: MarkedContent): Loc[] {
  return [...doc.masks, ...doc.fields.flatMap((f) => f.spans)];
}

/** loc이 단위 안의 올바른 범위면 그 글자, 아니면 null */
function textAt(doc: MarkedContent, loc: Loc): string | null {
  try {
    const text = getUnitText(doc, loc);
    if (!(loc.start >= 0 && loc.start < loc.end && loc.end <= text.length)) return null;
    return text.slice(loc.start, loc.end);
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function candidates(doc: MarkedContent): { pii: PiiCandidate[]; fields: FieldCandidate[] } {
  const taken = marked(doc);
  const free = (c: { loc: Loc; text: string }) =>
    !doc.dismissed.includes(candidateKey(c)) && !taken.some((l) => overlaps(l, c.loc));
  const pii = detectPii(doc).filter(free);
  const fields = detectFields(doc).filter(
    (c) => free(c) && !pii.some((x) => overlaps(x.loc, c.loc)),
  );
  return { pii, fields };
}

export function addMask<T extends MarkedContent>(
  doc: T,
  loc: Loc,
  category: MaskCategory,
): EditResult<T> {
  if (isImported(doc)) return fail(MSG.imported);
  if (textAt(doc, loc) === null) return fail(MSG.badLoc);
  if (marked(doc).some((l) => overlaps(l, loc))) return fail(MSG.overlap);
  return done({ ...doc, masks: [...doc.masks, { ...loc, category } as Mask] });
}

export function removeMask<T extends MarkedContent>(doc: T, index: number): EditResult<T> {
  if (isImported(doc)) return fail(MSG.imported);
  if (!Number.isInteger(index) || index < 0 || index >= doc.masks.length) return fail(MSG.noMask);
  return done({ ...doc, masks: doc.masks.filter((_, i) => i !== index) });
}

function nextKey(doc: MarkedContent, kind: FieldKind): string {
  if (kind === "schoolYear" || kind === "subject") return kind;
  const used = new Set(doc.fields.map((f) => f.key));
  let n = 1;
  while (used.has(`${kind}-${n}`)) n++;
  return `${kind}-${n}`;
}

export function addField<T extends MarkedContent>(doc: T, loc: Loc, def: FieldDef): EditResult<T> {
  if (def.label.trim() === "") return fail(MSG.label);
  const text = textAt(doc, loc);
  if (text === null) return fail(MSG.badLoc);
  if (marked(doc).some((l) => overlaps(l, loc))) return fail(MSG.overlap);
  if (def.kind === "schoolYear" && !/^\d{4}$/.test(text)) return fail(MSG.year);
  const same = doc.fields.find((f) => f.kind === def.kind && f.original === text);
  if (same)
    return done({
      ...doc,
      fields: doc.fields.map((f) => (f === same ? { ...f, spans: [...f.spans, loc] } : f)),
    });
  if (def.kind === "subject" && doc.fields.some((f) => f.kind === "subject"))
    return fail(MSG.subject);
  const field: Field = {
    key: nextKey(doc, def.kind),
    kind: def.kind,
    label: def.label.trim(),
    fill: def.fill,
    original: text,
    spans: [loc],
  };
  return done({ ...doc, fields: [...doc.fields, field] });
}

export function addSpan<T extends MarkedContent>(doc: T, key: string, loc: Loc): EditResult<T> {
  const field = doc.fields.find((f) => f.key === key);
  if (!field) return fail(MSG.noField);
  const text = textAt(doc, loc);
  if (text === null) return fail(MSG.badLoc);
  if (marked(doc).some((l) => overlaps(l, loc))) return fail(MSG.overlap);
  if (text !== field.original) return fail(MSG.original);
  return done({
    ...doc,
    fields: doc.fields.map((f) => (f === field ? { ...f, spans: [...f.spans, loc] } : f)),
  });
}

export function removeSpan<T extends MarkedContent>(
  doc: T,
  key: string,
  index: number,
): EditResult<T> {
  const field = doc.fields.find((f) => f.key === key);
  if (!field) return fail(MSG.noField);
  if (!Number.isInteger(index) || index < 0 || index >= field.spans.length) return fail(MSG.noSpan);
  const spans = field.spans.filter((_, i) => i !== index);
  const fields =
    spans.length === 0
      ? doc.fields.filter((f) => f !== field)
      : doc.fields.map((f) => (f === field ? { ...f, spans } : f));
  return done({ ...doc, fields });
}

export function updateField<T extends MarkedContent>(
  doc: T,
  key: string,
  patch: Partial<FieldDef>,
): EditResult<T> {
  const field = doc.fields.find((f) => f.key === key);
  if (!field) return fail(MSG.noField);
  if (patch.label !== undefined && patch.label.trim() === "") return fail(MSG.label);
  const kind = patch.kind ?? field.kind;
  if (kind !== field.kind) {
    if (kind === "schoolYear" && !/^\d{4}$/.test(field.original)) return fail(MSG.year);
    if (kind === "subject" && doc.fields.some((f) => f !== field && f.kind === "subject"))
      return fail(MSG.subject);
  }
  const next: Field = {
    ...field,
    kind,
    label: patch.label?.trim() ?? field.label,
    fill: patch.fill ?? field.fill,
  };
  return done({ ...doc, fields: doc.fields.map((f) => (f === field ? next : f)) });
}

export function subjectSuggestions(doc: MarkedContent): Loc[] {
  const subject = doc.fields.find((f) => f.kind === "subject");
  if (!subject || subject.original === "") return [];
  const taken = marked(doc);
  const out: Loc[] = [];
  const units: Loc[] = [{ in: "title", start: 0, end: 0 }];
  (doc.body ?? []).forEach((block, b) => {
    if (block.type === "p") units.push({ in: "body", block: b, start: 0, end: 0 });
    else
      block.rows.forEach((row, r) =>
        row.forEach((_, c) => units.push({ in: "body", block: b, cell: [r, c], start: 0, end: 0 })),
      );
  });
  for (const u of units) {
    const text = getUnitText(doc, u);
    for (
      let at = text.indexOf(subject.original);
      at >= 0;
      at = text.indexOf(subject.original, at + subject.original.length)
    ) {
      const loc: Loc = { ...u, start: at, end: at + subject.original.length };
      if (!taken.some((l) => overlaps(l, loc))) out.push(loc);
    }
  }
  return out;
}

export function dismiss<T extends MarkedContent>(doc: T, key: string): T {
  return doc.dismissed.includes(key) ? doc : { ...doc, dismissed: [...doc.dismissed, key] };
}

/** 본문 위치를 바꾸는 함수. null을 돌려주면 그 위치를 지운다. */
function remapBody<T extends MarkedContent>(
  doc: T,
  body: Block[] | null,
  map: (loc: Loc) => Loc | null,
  keepDismissed: (key: string) => boolean,
): T {
  const remap = (loc: Loc): Loc | null => (loc.in === "title" ? loc : map(loc));
  const masks = doc.masks.flatMap((m) => {
    const l = remap(m);
    return l ? [{ ...l, category: m.category } as Mask] : [];
  });
  const fields = doc.fields.flatMap((f) => {
    const spans = f.spans.flatMap((s) => {
      const l = remap(s);
      return l ? [l] : [];
    });
    return spans.length ? [{ ...f, spans }] : [];
  });
  return { ...doc, body, masks, fields, dismissed: doc.dismissed.filter(keepDismissed) };
}

export function setBody<T extends MarkedContent>(doc: T, body: Block[] | null): EditResult<T> {
  if (isImported(doc)) return fail(MSG.imported);
  return done(
    remapBody(
      doc,
      body,
      () => null,
      (k) => k.startsWith("title:"),
    ),
  );
}

export function deleteBlock<T extends MarkedContent>(doc: T, block: number): EditResult<T> {
  if (isImported(doc)) return fail(MSG.imported);
  if (!doc.body || !Number.isInteger(block) || block < 0 || block >= doc.body.length)
    return fail(MSG.noBlock);
  const body = doc.body.filter((_, i) => i !== block);
  const map = (l: Loc): Loc | null => {
    if (l.in !== "body" || l.block === block) return l.in === "body" ? null : l;
    return l.block > block ? { ...l, block: l.block - 1 } : l;
  };
  return done(remapBody(doc, body, map, () => false));
}

export function tableToLines<T extends MarkedContent>(doc: T, block: number): EditResult<T> {
  if (isImported(doc)) return fail(MSG.imported);
  const table = doc.body?.[block];
  if (!doc.body || !table) return fail(MSG.noBlock);
  if (table.type !== "table") return fail(MSG.notTable);
  const cellText = (c: Cell) => c.text.replace(/\r?\n/g, " ");
  const lines: Block[] = table.rows.map((row) => ({
    type: "p",
    text: row.map(cellText).join(" "),
  }));
  // 칸마다 줄 안에서 시작하는 위치
  const offsets = table.rows.map((row) => {
    let at = 0;
    return row.map((c) => {
      const start = at;
      at += cellText(c).length + 1;
      return start;
    });
  });
  const shift = lines.length - 1;
  const body = [...doc.body.slice(0, block), ...lines, ...doc.body.slice(block + 1)];
  const map = (l: Loc): Loc | null => {
    if (l.in !== "body") return l;
    if (l.block < block) return l;
    if (l.block > block) return { ...l, block: l.block + shift };
    if (!l.cell) return null;
    const [r, c] = l.cell;
    const base = offsets[r]?.[c];
    if (base === undefined) return null;
    return { in: "body", block: block + r, start: base + l.start, end: base + l.end };
  };
  return done(remapBody(doc, body, map, () => false));
}

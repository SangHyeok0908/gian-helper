import type { Block, Content, Field, FieldKind, Loc, UnitRef } from "../types";
import { getUnitText, listUnits, setUnitText, unitKey } from "../units";
import type { MarkedContent } from "./types";

export const PLACEHOLDERS: Record<FieldKind, string> = {
  schoolYear: "0000",
  subject: "○○ 행사",
  datetime: "0000. 0. 0.(요일) 00:00~00:00",
  amount: "0,000,000원",
  count: "00명",
  text: "○○",
};

/** 가려진 뒤의 기안에서 강조 위치의 글자를 종류별 자리 표시 값으로 바꾸고 위치를 다시 계산한다. masks는 버린다(가림 표지 글자는 본문에 남는다). */
export function templateFromDocument(content: Content): {
  title: string;
  body: Block[];
  fields: Field[];
} {
  const units = new Map<string, { fi: number; si: number; loc: Loc }[]>();
  content.fields.forEach((f, fi) =>
    f.spans.forEach((loc, si) => {
      const key = unitKey(loc);
      units.set(key, [...(units.get(key) ?? []), { fi, si, loc }]);
    }),
  );

  let current: { title: string; body: Block[] | null } = {
    title: content.title,
    body: content.body,
  };
  const spans = content.fields.map((f) => [...f.spans]);
  for (const ref of listUnits(current)) {
    const list = [...(units.get(unitKey(ref)) ?? [])].sort((a, b) => a.loc.start - b.loc.start);
    if (list.length === 0) continue;
    const text = getUnitText(current, ref);
    let out = "";
    let last = 0;
    for (const { fi, si, loc } of list) {
      if (loc.start < last || loc.end > text.length) continue; // 겹치거나 범위를 벗어난 위치는 validateContent가 알려 준다.
      const placeholder = PLACEHOLDERS[content.fields[fi].kind];
      out += text.slice(last, loc.start);
      spans[fi][si] = { ...loc, start: out.length, end: out.length + placeholder.length };
      out += placeholder;
      last = loc.end;
    }
    out += text.slice(last);
    current = setUnitText(current, ref, out);
  }
  const fields = content.fields.map((f, i): Field => ({
    ...f,
    original: PLACEHOLDERS[f.kind],
    spans: spans[i],
  }));
  return { title: current.title, body: current.body ?? [], fields };
}

/** 글자 단위 하나의 글자를 바꾸고, 그 단위에 있던 강조 위치를 지운다(위치가 하나도 남지 않은 항목은 지운다). */
export function setUnitTextClearing<T extends MarkedContent>(
  doc: T,
  ref: UnitRef,
  text: string,
): T {
  const edited = setUnitText(doc, ref, text);
  const key = unitKey(ref);
  const fields = edited.fields
    .map((f) => ({ ...f, spans: f.spans.filter((s) => unitKey(s) !== key) }))
    .filter((f) => f.spans.length > 0);
  return { ...edited, fields, masks: edited.masks.filter((m) => unitKey(m) !== key) };
}

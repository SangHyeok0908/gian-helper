import type {
  Block,
  Cell,
  Content,
  Field,
  FieldKind,
  GianDocument,
  Loc,
  Mask,
  MaskCategory,
  UnitRef,
} from "../../src/core/types";
import { MASK_TOKENS } from "../../src/core/types";

// Markup: {{key|past value}} is a highlight field, [[category]] is a privacy mask.
export type AuthoredCell =
  string | { text: string; colSpan?: number; rowSpan?: number; header?: boolean };
export type AuthoredBlock = string | { table: AuthoredCell[][] };
export interface AuthoredFieldDef {
  key: string;
  kind: FieldKind;
  label: string;
  fill: "auto" | "input";
}
export interface AuthoredDoc {
  id: string;
  schoolYear: number;
  typeId: string;
  department?: string;
  producedOn?: string;
  docNumber?: string;
  fields: AuthoredFieldDef[];
  title: string;
  body: AuthoredBlock[] | null;
}

const TOKEN = /\{\{([^|}]+)\|([^}]*)\}\}|\[\[([a-z]+)\]\]/g;

export function buildContent(a: {
  fields: AuthoredFieldDef[];
  title: string;
  body: AuthoredBlock[] | null;
}): Content {
  const defs = new Map(a.fields.map((f) => [f.key, f]));
  const originals = new Map<string, string>();
  const spans = new Map<string, Loc[]>();
  const masks: Mask[] = [];

  const scan = (raw: string, unit: UnitRef): string => {
    let text = "";
    let last = 0;
    for (const m of raw.matchAll(TOKEN)) {
      text += raw.slice(last, m.index);
      last = m.index + m[0].length;
      const start = text.length;
      if (m[1] !== undefined) {
        const key = m[1];
        if (!defs.has(key)) throw new Error(`undeclared field key: ${key}`);
        const seen = originals.get(key);
        if (seen !== undefined && seen !== m[2])
          throw new Error(`field ${key} has differing values: "${seen}" vs "${m[2]}"`);
        originals.set(key, m[2]);
        text += m[2];
        spans.set(key, [...(spans.get(key) ?? []), { ...unit, start, end: text.length }]);
      } else {
        if (!(m[3] in MASK_TOKENS)) throw new Error(`unknown mask category: ${m[3]}`);
        const category = m[3] as MaskCategory;
        text += MASK_TOKENS[category];
        masks.push({ ...unit, start, end: text.length, category });
      }
    }
    return text + raw.slice(last);
  };

  const title = scan(a.title, { in: "title" });
  const body: Block[] | null =
    a.body === null
      ? null
      : a.body.map((b, block) => {
          if (typeof b === "string") return { type: "p", text: scan(b, { in: "body", block }) };
          return {
            type: "table",
            rows: b.table.map((row, r) =>
              row.map((c, ci): Cell => {
                const cell = typeof c === "string" ? { text: c } : c;
                return { ...cell, text: scan(cell.text, { in: "body", block, cell: [r, ci] }) };
              }),
            ),
          };
        });

  const fields: Field[] = a.fields
    .filter((f) => spans.has(f.key))
    .map((f) => ({ ...f, original: originals.get(f.key)!, spans: spans.get(f.key)! }));
  return { title, body, fields, masks };
}

export function buildDocument(a: AuthoredDoc): GianDocument {
  const { id, schoolYear, typeId, department, producedOn, docNumber } = a;
  return {
    id,
    schoolYear,
    typeId,
    department,
    producedOn,
    docNumber,
    ...buildContent(a),
    vector: "",
  };
}

// 본문의 이름은 원문에서 이미 「김O상」처럼 비식별되어 있다.
export const FICTIONAL_PII: Record<MaskCategory, string> = {
  name: "김O상",
  phone: "010-1234-5678",
  account: "123-456-789012",
  email: "kim.gasang@example.com",
  rrn: "000101-3000000",
  address: "가상특별시 가상구 가상로 12",
};

/** {{key|값}}은 값으로, [[category]]는 FICTIONAL_PII[category]로 바꾼 원문. 위치 정보는 만들지 않는다. */
export function rawContent(a: { title: string; body: AuthoredBlock[] | null }): {
  title: string;
  body: Block[] | null;
} {
  const plain = (s: string) =>
    s.replace(TOKEN, (_m, _key, value: string | undefined, category: string | undefined) => {
      if (value !== undefined) return value;
      if (!(category! in FICTIONAL_PII)) throw new Error(`unknown mask category: ${category}`);
      return FICTIONAL_PII[category as MaskCategory];
    });
  return {
    title: plain(a.title),
    body:
      a.body === null
        ? null
        : a.body.map((b): Block => {
            if (typeof b === "string") return { type: "p", text: plain(b) };
            return {
              type: "table",
              rows: b.table.map((row) =>
                row.map((c): Cell => {
                  const cell = typeof c === "string" ? { text: c } : c;
                  return { ...cell, text: plain(cell.text) };
                }),
              ),
            };
          }),
  };
}

import { GENERATOR } from "../config";
import { MASK_TOKENS, MISSING, type Draft, type UnitRef } from "./types";
import { getUnitText, listUnits, parseUnitKey, setUnitText, unitKey } from "./units";
import { occurrences } from "./review";
import type { SubstituteResult } from "./substitute";
// 모델이 돌려줄 JSON의 모양(WebLLM의 response_format에 그대로 넘긴다).
export const EDITS_JSON_SCHEMA = JSON.stringify({
  type: "object",
  additionalProperties: false,
  required: ["edits"],
  properties: {
    edits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["find", "replace"],
        properties: { find: { type: "string" }, replace: { type: "string" } },
      },
    },
  },
});

export interface ProposedEdit {
  find: string;
  replace: string;
}
export type DiscardReason =
  | "not-found"
  | "protected"
  | "newline"
  | "too-long"
  | "format-marker"
  | "no-change"
  | "duplicate"
  | "empty-replace"
  | "replace-exists"
  | "over-limit"
  | "number-change"
  | "too-short"
  | "label";
export interface AppliedEdit {
  id: number;
  find: string;
  replace: string;
  units: string[];
}
export interface EditOutcome {
  draft: Draft;
  applied: AppliedEdit[];
  discarded: { edit: ProposedEdit; reason: DiscardReason }[];
}

/** null이면 JSON으로 해석되지 않음. 문자열 쌍이 아닌 항목은 빼고 돌려준다(빠진 수는 invalid). */
export function parseEdits(raw: string): { edits: ProposedEdit[]; invalid: number } | null {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/```[a-zA-Z]*/g, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const list = (parsed as { edits?: unknown } | null)?.edits;
  if (!Array.isArray(list)) return null;
  const edits: ProposedEdit[] = [];
  let invalid = 0;
  for (const item of list) {
    const it = item as { find?: unknown; replace?: unknown } | null;
    if (
      it &&
      typeof it === "object" &&
      typeof it.find === "string" &&
      typeof it.replace === "string"
    )
      edits.push({ find: it.find, replace: it.replace });
    else invalid++;
  }
  return { edits, invalid };
}

const ITEM = "(?:\\d+|[가나다라마바사아자차카타파하])";
const MARKER_SOURCE = `(^|\\s)${ITEM}[.)](?=\\s|$)|\\(${ITEM}\\)|끝\\.`;
const FORMAT_MARKER = new RegExp(MARKER_SOURCE);
const KEPT_TOKENS = [MISSING, ...Object.values(MASK_TOKENS)];

/** 글자 단위 안의 서식 표지("마.", "(1)", "끝.") 자리. 앞의 공백은 표지에 넣지 않는다. */
function markerSpans(text: string): [number, number][] {
  return [...text.matchAll(new RegExp(MARKER_SOURCE, "g"))].map((m) => [
    m.index + (m[1]?.length ?? 0),
    m.index + m[0].length,
  ]);
}
/** 줄 앞의 항목 이름("다. 수강 대상:", "주요 성과:")이 차지하는 자리. 쌍점까지 넣는다. */
const LABEL = new RegExp(
  `^(\\s*(?:${ITEM}[.)]\\s+|\\(${ITEM}\\)\\s*)?)([^:：\\n]{1,20}?\\s*[:：])`,
  "gm",
);
function labelSpans(text: string): [number, number][] {
  return [...text.matchAll(LABEL)]
    .filter((m) => /\p{L}/u.test(m[2]))
    .map((m) => [m.index + m[1].length, m.index + m[0].length]);
}
/** 두 줄 이상인 표의 첫 줄은 항목 이름 줄로 본다. */
function isHeaderCell(draft: Draft, ref: UnitRef): boolean {
  if (ref.in !== "body" || !ref.cell || ref.cell[0] !== 0) return false;
  const block = draft.body[ref.block];
  return block?.type === "table" && block.rows.length >= 2;
}
/** 숫자 묶음("30", "200,000")을 나온 차례대로. 끝에 붙은 쉼표는 문장 부호로 본다. */
const numbersIn = (s: string) =>
  (s.match(/\d[\d,]*/g) ?? []).map((n) => n.replace(/,+$/, "")).join("|");
const overlapsAny = (text: string, find: string, spans: number[][]) =>
  occurrences(text, find).some((p) => spans.some(([s, e]) => p < e && s < p + find.length));

export function applyEdits(
  draft: Draft,
  edits: ProposedEdit[],
  protectedTexts: string[],
  limits: { maxEdits: number; maxReplaceChars: number } = {
    maxEdits: GENERATOR.maxEdits,
    maxReplaceChars: GENERATOR.maxReplaceChars,
  },
): EditOutcome {
  const keep = [...KEPT_TOKENS, ...protectedTexts.filter((s) => s !== "")];
  const applied: AppliedEdit[] = [];
  const discarded: EditOutcome["discarded"] = [];
  const seen = new Set<string>();
  let current = draft;

  edits.forEach((edit, i) => {
    const discard = (reason: DiscardReason) => {
      discarded.push({ edit, reason });
    };
    if (i >= limits.maxEdits) return discard("over-limit");
    const { find, replace } = edit;
    if (find === replace) return discard("no-change");
    if (seen.has(find)) return discard("duplicate");
    seen.add(find);
    if (replace === "") return discard("empty-replace");
    if (/[\r\n]/.test(find) || /[\r\n]/.test(replace)) return discard("newline");
    if (replace.length > limits.maxReplaceChars) return discard("too-long");
    if (FORMAT_MARKER.test(find) || FORMAT_MARKER.test(replace)) return discard("format-marker");
    // 모델이 미입력 표지나 가림 표지를 써 넣으면 선생님이 채울 자리가 새로 생긴다.
    if (KEPT_TOKENS.some((t) => replace.includes(t))) return discard("protected");
    const hits =
      find === "" ? [] : listUnits(current).filter((u) => getUnitText(current, u).includes(find));
    if (hits.length === 0) return discard("not-found");
    if (hits.some((u) => getUnitText(current, u).includes(replace)))
      return discard("replace-exists");
    // 한 replace가 다른 replace를 품으면, 하나를 되돌릴 때 다른 교체의 글자까지 바뀐다.
    const hitKeys = hits.map(unitKey);
    const tangled = applied.some(
      (a) =>
        a.units.some((k) => hitKeys.includes(k)) &&
        (a.replace.includes(replace) || replace.includes(a.replace)),
    );
    if (tangled) return discard("replace-exists");
    const texts = hits.map((u) => getUnitText(current, u));
    if (
      texts.some((text) =>
        overlapsAny(
          text,
          find,
          keep.flatMap((k) => occurrences(text, k).map((p) => [p, p + k.length])),
        ),
      )
    )
      return discard("protected");
    if (texts.some((text) => overlapsAny(text, find, markerSpans(text))))
      return discard("format-marker");
    if (find.trim().length < 2 || !/[\p{L}\p{N}]/u.test(find)) return discard("too-short");
    // 숫자가 바뀌면 지난 값 경고(주황)가 사라지므로, 숫자는 선생님이 직접 고친다.
    if (numbersIn(find) !== numbersIn(replace)) return discard("number-change");
    // 양식의 항목 이름을 바꾸면 서식이 달라지므로, 항목 이름 뒤의 내용만 바꾼다.
    if (
      hits.some((u) => isHeaderCell(current, u)) ||
      texts.some((text) => overlapsAny(text, find, labelSpans(text)))
    )
      return discard("label");
    // 교체한 결과의 앞뒤 글자가 이어져 표지가 새로 생기는지("완료." → "끝.") 센다.
    const nexts = texts.map((text) => text.split(find).join(replace));
    const count = (text: string, needle: string) => occurrences(text, needle).length;
    if (texts.some((text, j) => markerSpans(text).length !== markerSpans(nexts[j]).length))
      return discard("format-marker");
    if (texts.some((text, j) => KEPT_TOKENS.some((t) => count(text, t) !== count(nexts[j], t))))
      return discard("protected");
    hits.forEach((u, j) => {
      current = setUnitText(current, u, nexts[j]);
    });
    applied.push({ id: applied.length + 1, find, replace, units: hitKeys });
  });
  return { draft: current, applied, discarded };
}

/** edit.units 안에 남아 있는 replace만 find로 되돌린다. 남은 것이 없으면 draft를 그대로 돌려준다. */
export function revertEdit(draft: Draft, edit: AppliedEdit): Draft {
  let current = draft;
  for (const key of edit.units) {
    try {
      const ref = parseUnitKey(key);
      const text = getUnitText(current, ref);
      if (text.includes(edit.replace))
        current = setUnitText(current, ref, text.split(edit.replace).join(edit.find));
    } catch {
      /* 그 글자 단위가 이제 없으면 건너뛴다 */
    }
  }
  return current;
}

/** 지금 초안에 replace가 하나라도 남아 있는 교체만 돌려준다. */
export function liveEdits(draft: Draft, applied: AppliedEdit[]): AppliedEdit[] {
  return applied.filter((e) =>
    e.units.some((key) => {
      try {
        return getUnitText(draft, parseUnitKey(key)).includes(e.replace);
      } catch {
        return false;
      }
    }),
  );
}

export function autoReplaceTopic(a: {
  fromTemplate: boolean;
  hasSubjectField: boolean;
  subjectConfirmed: boolean;
  result: SubstituteResult;
  request: string;
  sourceTitle: string;
}): { oldSubject: string; newSubject: string } | null {
  if (a.fromTemplate) return null;
  if (a.hasSubjectField) {
    const { oldSubject, newSubject, subjectChanged } = a.result;
    return a.subjectConfirmed && subjectChanged && oldSubject && newSubject
      ? { oldSubject, newSubject }
      : null;
  }
  const request = a.request.trim();
  return request === "" ? null : { oldSubject: a.sourceTitle, newSubject: request };
}

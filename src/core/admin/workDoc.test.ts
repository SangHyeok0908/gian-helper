import { describe, expect, it } from "vitest";
import { detectFields } from "../detect/field";
import type { Field } from "../types";
import { parseUnitKey, unitKey } from "../units";
import { loc, locOf, ok, p, rawFee, titleLoc, withCellField, work } from "./testHelpers";
import type { WorkDoc } from "./types";
import {
  addField,
  addMask,
  addSpan,
  candidateKey,
  candidates,
  deleteBlock,
  defaultFill,
  dismiss,
  removeMask,
  removeSpan,
  setBody,
  subjectSuggestions,
  tableToLines,
  updateField,
} from "./workDoc";

const YEAR = { kind: "schoolYear", label: "학년도", fill: "auto" } as const;
const SUBJECT = { kind: "subject", label: "행사명", fill: "input" } as const;
const OVERLAP = { ok: false, message: "이미 지정한 부분과 겹칩니다." };
const IMPORTED = { ok: false, message: "불러온 기안은 본문과 가린 부분을 고칠 수 없습니다." };

function marked(): WorkDoc {
  let d = work(rawFee);
  const phone = candidates(d).pii.find((x) => x.category === "phone")!;
  d = ok(addMask(d, phone.loc, "phone"));
  d = ok(addField(d, titleLoc(d, "2024"), YEAR));
  d = ok(addField(d, locOf(d, 0, "2024"), YEAR));
  return ok(addField(d, titleLoc(d, "진로 특강"), SUBJECT));
}

describe("candidates", () => {
  it("drops candidates already masked, and keys them by unit, range and text", () => {
    let d = work(rawFee);
    const phone = candidates(d).pii.find((x) => x.category === "phone")!;
    expect(candidateKey(phone)).toBe(
      `${unitKey(phone.loc)}:${phone.loc.start}:${phone.loc.end}:${phone.text}`,
    );
    d = ok(addMask(d, phone.loc, "phone"));
    expect(candidates(d).pii.some((x) => x.category === "phone")).toBe(false);
    expect(addMask(d, phone.loc, "phone")).toEqual(OVERLAP);
  });
  it("drops candidates the user dismissed", () => {
    const d = work(rawFee);
    const f = candidates(d).fields[0];
    const after = dismiss(d, candidateKey(f));
    expect(candidates(after).fields.map(candidateKey)).not.toContain(candidateKey(f));
    expect(dismiss(after, candidateKey(f)).dismissed).toHaveLength(1);
    expect(d.dismissed).toEqual([]);
  });
  it("drops field candidates overlapping marked fields or pii candidates", () => {
    const d = work(rawFee);
    const { pii, fields } = candidates(d);
    for (const f of fields) {
      for (const x of pii) {
        const same = unitKey(f.loc) === unitKey(x.loc);
        expect(same && f.loc.start < x.loc.end && x.loc.start < f.loc.end).toBe(false);
      }
    }
    expect(fields.length).toBeLessThanOrEqual(detectFields(d).length);
    const first = fields[0];
    const marked1 = ok(
      addField(d, first.loc, { kind: first.kind, label: first.label, fill: "input" }),
    );
    expect(candidates(marked1).fields.map(candidateKey)).not.toContain(candidateKey(first));
  });
});

describe("masks", () => {
  it("adds and removes masks without touching the input", () => {
    const d = work(rawFee);
    const phone = candidates(d).pii.find((x) => x.category === "phone")!;
    const d2 = ok(addMask(d, phone.loc, "phone"));
    expect(d.masks).toEqual([]);
    expect(d2.masks).toEqual([{ ...phone.loc, category: "phone" }]);
    expect(ok(removeMask(d2, 0)).masks).toEqual([]);
    expect(removeMask(d2, 5).ok).toBe(false);
  });
  it("refuses a mask over a marked field span", () => {
    const d = marked();
    expect(addMask(d, titleLoc(d, "2024"), "name")).toEqual(OVERLAP);
  });
  it("refuses mask edits on imported docs", () => {
    const d = work(rawFee);
    const imp: WorkDoc = { ...d, origin: "imported" };
    expect(addMask(imp, loc(0, 0, 1), "name")).toEqual(IMPORTED);
    expect(removeMask({ ...imp, masks: [{ ...loc(0, 0, 1), category: "name" }] }, 0)).toEqual(
      IMPORTED,
    );
  });
});

describe("fields", () => {
  it("merges same kind and text into one field, keyed schoolYear / subject / kind-n", () => {
    let d = marked();
    expect(d.fields).toHaveLength(2);
    expect(d.fields[0]).toMatchObject({ key: "schoolYear", original: "2024" });
    expect(d.fields[0].spans).toHaveLength(2);
    expect(d.fields[1].key).toBe("subject");
    d = ok(addField(d, locOf(d, 5, "230,000원"), { kind: "amount", label: "금액", fill: "input" }));
    d = ok(addField(d, locOf(d, 2, "2024"), { kind: "text", label: "연도", fill: "input" }));
    expect(d.fields.map((f) => f.key)).toEqual(["schoolYear", "subject", "amount-1", "text-1"]);
  });
  it("reuses the smallest unused n", () => {
    let d = work(rawFee);
    d = ok(addField(d, locOf(d, 5, "230,000원"), { kind: "amount", label: "금액", fill: "input" }));
    d = { ...d, fields: [{ ...d.fields[0], key: "amount-2" }] };
    d = ok(addField(d, titleLoc(d, "2024"), { kind: "amount", label: "금액", fill: "input" }));
    expect(d.fields.map((f) => f.key)).toEqual(["amount-2", "amount-1"]);
  });
  it("validates school year, subject, label and overlap", () => {
    const d = marked();
    expect(addField(work(rawFee), titleLoc(d, "2024학년도"), YEAR)).toEqual({
      ok: false,
      message: "학년도 항목은 연도 숫자 네 자리만 선택해 주세요.",
    });
    expect(addField(d, titleLoc(d, "외부 강사"), SUBJECT)).toEqual({
      ok: false,
      message: "주제 항목은 기안마다 하나만 지정할 수 있습니다.",
    });
    expect(
      addField(d, titleLoc(d, "외부 강사"), { kind: "text", label: "  ", fill: "input" }),
    ).toEqual({ ok: false, message: "항목 이름을 입력해 주세요." });
    expect(addField(d, titleLoc(d, "2024"), YEAR)).toEqual(OVERLAP);
    expect(addField(d, { in: "title", start: 0, end: 999 }, SUBJECT).ok).toBe(false);
  });
  it("adds, validates and removes spans; removing the last span removes the field", () => {
    let d = marked();
    const loc2 = locOf(d, 2, "2024");
    d = ok(addSpan(d, "schoolYear", loc2));
    expect(d.fields[0].spans).toHaveLength(3);
    expect(addSpan(d, "schoolYear", loc2)).toEqual(OVERLAP);
    expect(addSpan(d, "schoolYear", titleLoc(d, "외부 강사"))).toEqual({
      ok: false,
      message: "선택한 글자가 이 항목의 원래 값과 다릅니다.",
    });
    expect(addSpan(d, "nope", loc2).ok).toBe(false);
    d = ok(removeSpan(d, "schoolYear", 0));
    expect(d.fields[0].spans).toHaveLength(2);
    expect(removeSpan(d, "schoolYear", 9).ok).toBe(false);
    d = ok(removeSpan(ok(removeSpan(d, "schoolYear", 0)), "schoolYear", 0));
    expect(d.fields.map((f) => f.key)).toEqual(["subject"]);
  });
  it("updates label and fill only", () => {
    const d = marked();
    const u = ok(updateField(d, "subject", { label: "행사", fill: "auto" }));
    expect(u.fields[1]).toMatchObject({ key: "subject", label: "행사", fill: "auto" });
    expect(d.fields[1].label).toBe("행사명");
    expect(updateField(d, "subject", { label: " " })).toEqual({
      ok: false,
      message: "항목 이름을 입력해 주세요.",
    });
    expect(updateField(d, "zzz", { label: "x" }).ok).toBe(false);
  });
  it("suggests other places of the subject text that are free", () => {
    const d = marked();
    const s = subjectSuggestions(d);
    expect(s).toHaveLength(2);
    expect(s.map((x) => x.in === "body" && x.block)).toEqual([0, 1]);
    expect(subjectSuggestions(work(rawFee))).toEqual([]);
    const taken = ok(addSpan(d, "subject", s[0]));
    expect(subjectSuggestions(taken)).toHaveLength(1);
  });
  it("defaults fill to auto only for schoolYear", () => {
    expect(defaultFill("schoolYear")).toBe("auto");
    for (const k of ["subject", "datetime", "amount", "count", "text"] as const)
      expect(defaultFill(k)).toBe("input");
  });
  it("keeps edit functions from changing reviewed", () => {
    const d = { ...marked(), reviewed: true };
    expect(ok(addMask(d, locOf(d, 5, "230"), "name")).reviewed).toBe(true);
  });
});

describe("body edits", () => {
  it("setBody keeps title marks and drops body marks and dismissals", () => {
    let d = marked();
    d = dismiss(d, "b3:0:1:x");
    d = dismiss(d, "title:0:1:y");
    const r = ok(setBody(d, [p("새 본문")]));
    expect(r.body).toEqual([p("새 본문")]);
    expect(r.fields.every((f) => f.spans.every((s) => s.in === "title"))).toBe(true);
    expect(r.fields.map((f) => f.key)).toEqual(["schoolYear", "subject"]);
    expect(r.fields[0].spans).toHaveLength(1);
    expect(r.dismissed).toEqual(["title:0:1:y"]);
    expect(ok(setBody(d, null)).body).toBeNull();
    expect(setBody({ ...d, origin: "imported" }, null)).toEqual(IMPORTED);
    const bodyOnly = ok(
      addField(work(rawFee), locOf(work(rawFee), 5, "230,000원"), {
        kind: "amount",
        label: "금액",
        fill: "input",
      }),
    );
    expect(ok(setBody(bodyOnly, [p("x")])).fields).toEqual([]);
  });
  it("deleteBlock removes marks in the block and shifts later blocks", () => {
    const d = ok(
      addField(withCellField, locOf(withCellField, 5, "230,000원"), {
        kind: "amount",
        label: "금액",
        fill: "input",
      }),
    );
    expect(d.fields[0].spans).toHaveLength(2); // 블록 5와 표 칸
    const r = ok(deleteBlock({ ...d, dismissed: ["b1:0:1:x"] }, 5));
    expect(r.body).toHaveLength(d.body!.length - 1);
    expect(r.fields[0].spans).toEqual([{ in: "body", block: 5, cell: [3, 1], start: 0, end: 8 }]);
    expect(r.dismissed).toEqual([]);
    expect(deleteBlock(d, 99).ok).toBe(false);
    expect(deleteBlock({ ...d, origin: "imported" }, 5)).toEqual(IMPORTED);
    const gone = ok(deleteBlock(withCellField, 6));
    expect(gone.fields).toEqual([]);
  });
  it("tableToLines turns table rows into paragraphs and moves marks", () => {
    const lined = ok(tableToLines(withCellField, 6));
    expect(lined.body).toHaveLength(withCellField.body!.length + 3);
    expect(lined.body![9]).toEqual({ type: "p", text: "합계 230,000원" });
    expect(lined.fields[0].spans).toContainEqual({ in: "body", block: 9, start: 3, end: 11 });
    expect(lined.body![10]).toEqual(withCellField.body![7]);
    expect(withCellField.body![6].type).toBe("table");
    expect(tableToLines(withCellField, 5).ok).toBe(false);
    expect(tableToLines({ ...withCellField, origin: "imported" }, 6)).toEqual(IMPORTED);
  });
  it("tableToLines shifts later blocks' marks, replaces newlines in cells and clears dismissed", () => {
    const body = [
      p("앞"),
      { type: "table" as const, rows: [[{ text: "가\n나" }, { text: "다" }], [{ text: "라" }]] },
      p("뒤 금액 5원"),
    ];
    let d = work({ title: "t", body });
    d = ok(addField(d, locOf(d, 2, "5원"), { kind: "amount", label: "금액", fill: "input" }));
    d = ok(addMask(d, { in: "body", block: 1, cell: [0, 1], start: 0, end: 1 }, "name"));
    const r = ok(tableToLines({ ...d, dismissed: ["a"] }, 1));
    expect(r.body).toEqual([p("앞"), p("가 나 다"), p("라"), p("뒤 금액 5원")]);
    expect(r.fields[0].spans).toEqual([{ in: "body", block: 3, start: 5, end: 7 }]);
    expect(r.masks).toEqual([{ in: "body", block: 1, start: 4, end: 5, category: "name" }]);
    expect(r.dismissed).toEqual([]);
  });
});

describe("unit keys", () => {
  it("round-trips through candidateKey units", () => {
    const k = unitKey({ in: "body", block: 4, cell: [2, 1] });
    expect(parseUnitKey(k)).toEqual({ in: "body", block: 4, cell: [2, 1] });
  });
  it("typed fields stay Field-shaped", () => {
    const f: Field = marked().fields[0];
    expect(f.spans.length).toBeGreaterThan(0);
  });
});

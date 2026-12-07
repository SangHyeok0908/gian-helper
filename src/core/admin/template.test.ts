import { documents } from "../../../fixtures/authoring/index";
import { validateContent } from "../dataFile";
import { getUnitText, listUnits } from "../units";
import { PLACEHOLDERS, setUnitTextClearing, templateFromDocument } from "./template";

const d1 = () => documents.find((d) => d.id === "d-0001")!;

test("PLACEHOLDERS는 종류마다 자리 표시 값을 갖는다", () => {
  expect(PLACEHOLDERS).toEqual({
    schoolYear: "0000",
    subject: "○○ 행사",
    datetime: "0000. 0. 0.(요일) 00:00~00:00",
    amount: "0,000,000원",
    count: "00명",
    text: "○○",
  });
});

test("검수한 기안의 강조 위치를 종류별 자리 표시 값으로 바꾸고 위치를 다시 계산", () => {
  const t = templateFromDocument(d1());
  expect(t.title).toBe("0000학년도 2학기 ○○ 행사 운영 계획");
  expect(t.fields.find((f) => f.kind === "schoolYear")!.spans[0]).toEqual({
    in: "title",
    start: 0,
    end: 4,
  });
  expect(t.fields.find((f) => f.kind === "subject")!.spans[0]).toEqual({
    in: "title",
    start: 12,
    end: 17,
  });
  expect(validateContent({ ...t, masks: [] }, "t")).toEqual([]);
  expect(JSON.stringify(t)).not.toContain("AI 해커톤");
  expect(JSON.stringify(t)).not.toContain("1,200,000원");
  // 모든 항목의 original은 자리 표시 값이고, 위치의 글자와 같다
  for (const f of t.fields) {
    expect(f.original).toBe(PLACEHOLDERS[f.kind]);
    for (const s of f.spans) expect(getUnitText(t, s).slice(s.start, s.end)).toBe(f.original);
  }
  expect("masks" in t).toBe(false);
});

test("같은 글자 단위의 앞선 위치가 길이를 바꿔도 뒤의 위치가 맞는다", () => {
  const t = templateFromDocument(d1());
  const body = t.body.map((b) => (b.type === "p" ? b.text : "")).join("\n");
  expect(body).toContain("0000학년도 2학기 ○○ 행사을 다음과 같이");
  expect(listUnits(t).length).toBe(listUnits(d1()).length);
});

test("글자 단위의 글자를 바꾸면 그 단위의 강조 위치가 지워지고, 위치가 없는 항목은 사라짐", () => {
  const t = templateFromDocument(d1());
  const cleared = setUnitTextClearing(
    { ...t, masks: [], dismissed: [] },
    { in: "title" },
    "새 제목",
  );
  expect(cleared.title).toBe("새 제목");
  expect(cleared.fields.every((f) => f.spans.every((s) => s.in !== "title"))).toBe(true);
  expect(cleared.fields.every((f) => f.spans.length > 0)).toBe(true);
  expect(cleared.fields.find((f) => f.kind === "subject")).toBeDefined(); // 본문에 위치가 남아 있다
  expect(validateContent({ ...cleared, masks: [] }, "t")).toEqual([]);
});

test("위치가 하나뿐인 항목은 그 단위를 고치면 사라짐", () => {
  const t = templateFromDocument(d1());
  const dt = t.fields.find((f) => f.kind === "datetime")!;
  const ref = dt.spans[0];
  const cleared = setUnitTextClearing(
    { ...t, masks: [], dismissed: [] },
    ref.in === "title" ? { in: "title" } : { in: "body", block: ref.block, cell: ref.cell },
    "바뀐 글자",
  );
  expect(cleared.fields.some((f) => f.key === dt.key)).toBe(false);
});

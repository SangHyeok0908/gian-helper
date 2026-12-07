import { describe, expect, it } from "vitest";
import { EMBEDDING } from "../../src/config";
import { encodeVector, parseDataFile, validateContent } from "../../src/core/dataFile";
import { groupKeyOf, groups } from "./documents";
import { assembleEvalDataFile, evalDocTypes, evalDocuments } from "./index";
import { areas, programs } from "./programs";
import queries from "./queries.json";

const TYPES = [
  "event-plan",
  "result-report",
  "instructor-fee",
  "operating-expense",
  "meeting-expense",
];
const count = (t: string) => evalDocuments.filter((d) => d.typeId === t).length;
// 사업의 이름과 숫자를 지운 제목의 뼈대
const skeleton = (d: (typeof evalDocuments)[number]) =>
  d.title.replace(d.fields.find((x) => x.kind === "subject")!.original, "◇").replace(/\d+/g, "0");

describe("측정용 가상 기안", () => {
  it("300건 이상이고 id가 겹치지 않는다", () => {
    expect(evalDocuments.length).toBeGreaterThanOrEqual(300);
    expect(new Set(evalDocuments.map((d) => d.id)).size).toBe(evalDocuments.length);
  });
  it("유형은 다섯 가지이고 모두 30건 이상이며 교육운영비 지급 요청이 가장 많다", () => {
    expect(evalDocTypes.map((t) => t.id).sort()).toEqual([...TYPES].sort());
    for (const t of TYPES) expect(count(t), t).toBeGreaterThanOrEqual(30);
    for (const t of TYPES.filter((t) => t !== "operating-expense"))
      expect(count("operating-expense")).toBeGreaterThan(count(t));
  });
  it("사업 키는 40개 이상 50개 이하이고 분야는 20가지 이상이다", () => {
    const keys = new Set(programs.map((p) => p.program));
    expect(keys.size).toBeGreaterThanOrEqual(40);
    expect(keys.size).toBeLessThanOrEqual(50);
    expect(areas.length).toBeGreaterThanOrEqual(20);
  });
  it("분야 이름에 그 사업의 이름이 들어 있지 않다", () => {
    for (const p of programs)
      expect(p.area.replace(/\s/g, ""), p.program).not.toContain(p.subject.replace(/\s/g, ""));
  });
  it("제목의 뼈대가 15가지 이상이고 연도 표기 두 가지가 각각 30% 이상이다", () => {
    expect(new Set(evalDocuments.map(skeleton)).size).toBeGreaterThanOrEqual(15);
    const withHakNyeonDo = evalDocuments.filter((d) => /^\d{4}학년도/.test(d.title)).length;
    const yearOnly = evalDocuments.filter((d) => /^\d{4} /.test(d.title)).length;
    expect(withHakNyeonDo / evalDocuments.length).toBeGreaterThanOrEqual(0.3);
    expect(yearOnly / evalDocuments.length).toBeGreaterThanOrEqual(0.3);
  });
  it("유형마다 제목의 뼈대가 3가지 이상이다", () => {
    for (const t of TYPES)
      expect(
        new Set(evalDocuments.filter((d) => d.typeId === t).map(skeleton)).size,
        t,
      ).toBeGreaterThanOrEqual(3);
  });
  it("모든 문서가 내용 검증을 통과하고 제목에 사업의 이름이 한 번 들어 있다", () => {
    for (const d of evalDocuments) {
      expect(validateContent(d, d.id)).toEqual([]);
      const subject = d.fields.find((x) => x.kind === "subject")!;
      expect(d.title.split(subject.original).length - 1, d.title).toBe(1);
    }
  });
  it("본문이 없는 문서가 15건 이상이고 모두 문서번호가 있다", () => {
    const listOnly = evalDocuments.filter((d) => d.body === null);
    expect(listOnly.length).toBeGreaterThanOrEqual(15);
    for (const d of listOnly) expect(d.docNumber).toBeTruthy();
  });
  it("모든 문서가 묶음 하나에 속하고 묶음의 문서 수를 합하면 전체와 같다", () => {
    for (const d of evalDocuments) expect(groupKeyOf[d.id]).toMatch(/^[a-z0-9-]+:[a-z-]+$/);
    expect(groups.flatMap((g) => g.docIds).sort()).toEqual(evalDocuments.map((d) => d.id).sort());
    expect(new Set(groups.map((g) => g.key)).size).toBe(groups.length);
  });
  it("학교 이름을 본문에 쓰지 않는다", () =>
    expect(JSON.stringify(evalDocuments)).not.toContain("가상고등학교"));
  it("데이터 파일로 조립하면 형식 검증을 통과한다", () => {
    const v = encodeVector(new Float32Array(EMBEDDING.dim));
    const parsed = parseDataFile(
      JSON.parse(JSON.stringify(assembleEvalDataFile(evalDocuments.map(() => v)))),
    );
    expect(parsed.ok).toBe(true);
  });
});

describe("측정용 요청", () => {
  const used = queries.filter((q) => !("excluded" in q));
  it("정답이 있는 요청이 100건 이상, 정답이 없는 요청이 15건 이상 30건 이하이다", () => {
    expect(used.filter((q) => q.groups.length > 0).length).toBeGreaterThanOrEqual(100);
    const none = used.filter((q) => q.groups.length === 0).length;
    expect(none).toBeGreaterThanOrEqual(15);
    expect(none).toBeLessThanOrEqual(30);
  });
  it("id와 요청 문장이 겹치지 않는다", () => {
    expect(new Set(queries.map((q) => q.id)).size).toBe(queries.length);
    expect(new Set(queries.map((q) => q.query.trim())).size).toBe(queries.length);
  });
  it("정답으로 적힌 묶음이 모두 존재한다", () => {
    const keys = new Set(groups.map((g) => g.key));
    for (const q of queries)
      for (const g of q.groups) expect(keys.has(g), `${q.id}: ${g}`).toBe(true);
  });
});

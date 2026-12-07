import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN } from "../../config";
import { decodeText, parseCsv, readRegister, suggestMapping } from "./register";
import { FLAG_LABELS, groupKey, initialPicks, rowFlags } from "./selection";
import { REGISTER_COLUMNS, type RegisterRowData } from "./types";

const rules = { sensitiveWords: [...ADMIN.sensitiveWords], picksPerGroup: ADMIN.picksPerGroup };

const row = (o: {
  결재유형?: string;
  제목: string;
  producedOn?: string;
  docNumber?: string;
}): RegisterRowData => ({
  docNumber: o.docNumber ?? "x-1",
  title: o.제목,
  producedOn: o.producedOn ?? "2025-09-01",
  schoolYear: 2025,
  cols: {
    ...Object.fromEntries(REGISTER_COLUMNS.map((c) => [c, ""])),
    결재유형: o.결재유형 ?? "",
    제목: o.제목,
  } as RegisterRowData["cols"],
});

const records = parseCsv(
  decodeText(new Uint8Array(readFileSync("fixtures/admin/register-2026-11.csv"))),
);
const fixtureRows = readRegister(records, suggestMapping(records[0])).rows;
const docNumberOf = (title: string) => {
  const found = fixtureRows.filter((r) => r.title === title);
  expect(found).toHaveLength(1);
  return found[0].docNumber;
};

describe("groupKey", () => {
  it("연도, 학기, 회차 같은 숫자를 지워 같은 묶음으로 본다", () => {
    expect(groupKey("2025학년도 2학기 AI 해커톤 운영 계획")).toBe(
      groupKey("2024학년도 1학기 AI 해커톤 운영 계획"),
    );
    expect(groupKey("제3회 독서 토론 대회")).toBe(groupKey("제4회 독서 토론 대회"));
  });
  it("연속 공백을 줄이고 양끝을 다듬는다", () => {
    expect(groupKey("  2025학년도   계획 ")).toBe("계획");
  });
});

describe("rowFlags", () => {
  it("접수, 민감 업무, 반복 회계 순서로 표지를 붙인다", () => {
    expect(FLAG_LABELS).toEqual({
      receipt: "접수",
      sensitive: "민감 업무",
      accounting: "반복 회계",
    });
    expect(rowFlags(row({ 결재유형: "접수", 제목: "(자동이체) 학생 상담 비용" }), rules)).toEqual([
      "receipt",
      "sensitive",
      "accounting",
    ]);
  });
  it("앞 공백을 뗀 제목이 전각 괄호로 시작해도 반복 회계다", () => {
    expect(rowFlags(row({ 제목: "  （정기）우편요금 납부" }), rules)).toEqual(["accounting"]);
  });
  it("표지가 없는 제목은 빈 배열이다", () => {
    expect(rowFlags(row({ 제목: "[가상교육청] 과학 탐구 대회 안내" }), rules)).toEqual([]);
    expect(rowFlags(row({ 제목: "2025학년도 (가칭) 독서 캠프 계획" }), rules)).toEqual([]);
  });
});

describe("initialPicks", () => {
  it("표지 없는 행을 묶음마다 최근 순으로 고르고, 같은 날짜면 입력 순서가 앞선 행을 고른다", () => {
    const rows = [
      row({ 제목: "2022 캠프 계획", producedOn: "2022-03-01", docNumber: "a" }),
      row({ 제목: "2025 캠프 계획", producedOn: "2025-03-01", docNumber: "b" }),
      row({ 제목: "2024 캠프 계획", producedOn: "2025-03-01", docNumber: "c" }),
      row({ 제목: "2023 캠프 계획", producedOn: "2023-03-01", docNumber: "d" }),
      row({ 제목: "(자동이체) 요금", producedOn: "2025-03-01", docNumber: "e" }),
    ];
    expect([...initialPicks(rows, rules)].sort()).toEqual(["b", "c"]);
  });
  it("가상 문서등록대장 47행에서 36건을 고르고 표지 행은 10건이다", () => {
    const picks = initialPicks(fixtureRows, rules);
    expect(picks.size).toBe(36);
    expect(picks.has(docNumberOf("2023학년도 코딩 캠프 운영 계획"))).toBe(false);
    const flagged = fixtureRows.filter((r) => rowFlags(r, rules).length > 0);
    expect(flagged).toHaveLength(10);
    const count = (f: string) =>
      flagged.filter((r) => rowFlags(r, rules).includes(f as never)).length;
    expect([count("receipt"), count("sensitive"), count("accounting")]).toEqual([4, 3, 3]);
  });
});

import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { REGISTER_COLUMNS } from "../../src/core/admin/types";
import type { ParagraphBlock } from "../../src/core/types";
import { eventPlans } from "../authoring/eventPlans";
import { instructorFees } from "../authoring/instructorFees";
import { resultReports } from "../authoring/resultReports";
import { hackathon } from "../authoring/reference";
import { rawContent } from "../lib/markup";
import { buildOdt } from "../lib/odt";
import { sourcePath } from "./sources";

const REGISTER_HEADER_LINE = REGISTER_COLUMNS.join(",");
const readOdt = (docNumber: string) => unzipSync(readFileSync(sourcePath(docNumber)));

describe("admin fixtures", () => {
  it("authored ids are the ones the plan assumes", () => {
    expect(hackathon.id).toBe("d-0001");
    expect(eventPlans[0].id).toBe("d-0001");
    expect(instructorFees[0].id).toBe("d-0015");
    expect(resultReports[0].id).toBe("d-0027");
  });

  it("rawContent restores past values and fictional personal data", () => {
    const raw = rawContent(hackathon);
    expect(raw.body![7]).toEqual({ type: "p", text: "  마. 담당 교사: 김가상" });
    expect(raw.title).toBe("2025학년도 2학기 AI 해커톤 운영 계획");
    const fee = rawContent(instructorFees[0]);
    expect((fee.body![3] as ParagraphBlock).text).toBe("  나. 강사: 김가상 (지역 진로체험지원센터), 연락처 010-1234-5678");
  });

  it("writes the register as UTF-8 and CP949 with 47 rows", () => {
    const utf8 = readFileSync("fixtures/admin/register-2026-11.utf8.csv", "utf8");
    expect(utf8.split("\n")[0]).toBe(REGISTER_HEADER_LINE);
    expect(utf8.trimEnd().split("\n")).toHaveLength(48);
    expect(new TextDecoder("euc-kr").decode(readFileSync("fixtures/admin/register-2026-11.csv"))).toBe(utf8);
    expect(readFileSync("fixtures/admin/names.txt", "utf8")).toBe("김가상\n이가상\n");
  });

  it("writes an .odt shaped like the K-에듀파인 export", () => {
    const odt = readOdt("가상고등학교-10001");
    expect(Object.keys(odt)[0]).toBe("mimetype");
    expect(strFromU8(odt.mimetype)).toBe("application/vnd.oasis.opendocument.text");
    const xml = strFromU8(odt["content.xml"]);
    expect(xml).toContain("NormalField2¡본문¡");
    expect(xml).toContain("CellField102¡문서번호¡F");
    expect(xml).toContain("CellField64¡결재제목¡T");
    expect(xml).toContain("박가상");
    expect(xml).toContain("table:table-header-rows");
    expect(xml).toContain("table:number-columns-spanned");
    expect(xml).toContain("table:covered-table-cell");
    expect(sourcePath("가상고등학교-10015")).toContain("(가상고등학교-10015 (본문)) ");
    expect(sourcePath("가상고등학교-10027")).toContain(".odt");
  });

  it("emits one empty paragraph holding both bookmarks for an empty body", () => {
    const xml = strFromU8(unzipSync(buildOdt({ title: "빈 본문", docNumber: "가상고등학교-1", body: [] }))["content.xml"]);
    expect(xml).toMatch(/<text:p><text:bookmark-start text:name="NormalField2¡본문¡[^"]*"\/><text:bookmark-end text:name="NormalField2¡본문¡[^"]*"\/><\/text:p>/);
  });
});

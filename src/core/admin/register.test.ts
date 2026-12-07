import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  decodeText,
  mergeRows,
  missingRequired,
  parseCsv,
  readRegister,
  schoolYearFromTitle,
  suggestMapping,
} from "./register";
import { REGISTER_COLUMNS } from "./types";

const cp949 = () => new Uint8Array(readFileSync("fixtures/admin/register-2026-11.csv"));
const load = () => {
  const records = parseCsv(decodeText(cp949()));
  return { records, ...readRegister(records, suggestMapping(records[0])) };
};

describe("parseCsv", () => {
  it("따옴표, 쉼표, 줄바꿈, 끝의 빈 줄을 처리한다", () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,"줄\n바꿈",3\r\n\r\n')).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", "줄\n바꿈", "3"],
    ]);
  });
  it("칸 중간의 큰따옴표는 글자로 읽고 다음 줄을 삼키지 않는다", () => {
    expect(parseCsv('a,3" 규격,c\nd,e,f')).toEqual([
      ["a", '3" 규격', "c"],
      ["d", "e", "f"],
    ]);
  });
});

describe("decodeText", () => {
  it("BOM이 있으면 UTF-8로 읽고 BOM을 뗀다", () => {
    expect(
      decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("제목")])),
    ).toBe("제목");
  });
  it("BOM 없는 UTF-8은 UTF-8로 읽는다", () => {
    expect(decodeText(new TextEncoder().encode("제목"))).toBe("제목");
  });
  it("UTF-8이 아니면 euc-kr로 읽는다", () => {
    expect(decodeText(cp949()).startsWith("문서번호,결재유형")).toBe(true);
  });
});

describe("가상 문서등록대장", () => {
  it("머리글과 47개 행을 오류 없이 읽는다", () => {
    const { records, rows, errors } = load();
    expect(records[0]).toEqual([...REGISTER_COLUMNS]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(47);
    expect(rows.find((r) => r.docNumber === "가상고등학교-10001")).toMatchObject({
      producedOn: "2025-09-01",
      schoolYear: 2025,
    });
    expect(rows.some((r) => r.cols["공개제한근거"] === "6호, 7호")).toBe(true);
  });
});

describe("schoolYearFromTitle", () => {
  it("제목의 ○○○○학년도를 우선하고 없으면 등록일자로 정한다", () => {
    expect(schoolYearFromTitle("(자동이체) 2026년 2월 전기요금", "2026-02-10")).toBe(2025);
    expect(schoolYearFromTitle("2024학년도 운영 계획", "2026-02-10")).toBe(2024);
  });
});

describe("열 대응", () => {
  it("앞뒤 공백을 떼고 같은 이름이면 대응한다", () => {
    expect(suggestMapping([" 제목 ", "문서번호", "기타"])).toEqual({ 제목: 0, 문서번호: 1 });
  });
  it("필수 열 중 빠진 것을 알려 준다", () => {
    expect(missingRequired(suggestMapping(["제목", "번호", "일자"]))).toEqual([
      "문서번호",
      "등록일자",
    ]);
  });
});

describe("readRegister", () => {
  const mapping = { 제목: 0, 문서번호: 1, 등록일자: 2 };
  const HEAD = ["제목", "문서번호", "등록일자"];
  it("행마다 오류 문구를 만든다", () => {
    expect(
      readRegister(
        [
          ["제목", "문서번호", "등록일자"],
          ["가", "", "2025-01-01"],
          ["나", "N-2", "어제"],
        ],
        mapping,
      ).errors,
    ).toEqual([
      "1번째 행: 문서번호가 비어 있습니다.",
      '2번째 행: 등록일자("어제")를 날짜로 읽을 수 없습니다.',
    ]);
    expect(readRegister([HEAD, ["", "N-3", "2025-01-01"]], mapping).errors).toEqual([
      "1번째 행: 제목이 비어 있습니다.",
    ]);
  });
  it("다양한 날짜 형식을 YYYY-MM-DD로 만들고 대응 안 된 열은 빈 문자열로 둔다", () => {
    const { rows } = readRegister(
      [HEAD, ["가", "N-1", "2025. 3. 5 09:00"], ["나", "N-2", "2025/12/1"]],
      mapping,
    );
    expect(rows.map((r) => r.producedOn)).toEqual(["2025-03-05", "2025-12-01"]);
    expect(rows[0].cols["결재유형"]).toBe("");
    expect(rows[0].schoolYear).toBe(2025);
  });
  it("같은 파일 안에서 문서번호가 겹치면 처음 행만 남긴다", () => {
    const { rows } = readRegister(
      [HEAD, ["처음", "N-1", "2025-03-05"], ["나중", "N-1", "2025-03-06"]],
      mapping,
    );
    expect(rows.map((r) => r.title)).toEqual(["처음"]);
  });
  it("열의 수가 머리글과 다른 행은 알리고 건너뛴다", () => {
    const { rows, errors } = readRegister(
      [HEAD, ["가", "N-1", "2025-03-05"], ["나", "N-2"], ["다", "N-3", "2025-03-07", "더"]],
      mapping,
    );
    expect(rows.map((r) => r.docNumber)).toEqual(["N-1"]);
    expect(errors).toEqual([
      "2번째 행: 열의 수가 머리글과 다릅니다.",
      "3번째 행: 열의 수가 머리글과 다릅니다.",
    ]);
  });
});

describe("mergeRows", () => {
  it("같은 파일을 두 번 병합하면 모두 중복이고 선택 상태는 유지된다", () => {
    const { rows: data } = load();
    const first = mergeRows([], data);
    expect(first.added).toHaveLength(47);
    expect(first.duplicates).toBe(0);
    expect(first.rows.every((r) => !r.selected)).toBe(true);
    expect(first.rows.map((r) => r.order)).toEqual([...first.rows.keys()]);
    first.rows[0].selected = true;
    const second = mergeRows(first.rows, data);
    expect(second.duplicates).toBe(47);
    expect(second.added).toEqual([]);
    expect(second.rows).toHaveLength(47);
    expect(second.rows[0].selected).toBe(true);
  });
  it("새 행의 order는 기존 최댓값 다음부터이다", () => {
    const { rows: data } = load();
    const first = mergeRows([], data.slice(0, 2));
    const second = mergeRows(first.rows, data.slice(1, 4));
    expect(second.duplicates).toBe(1);
    expect(second.added.map((r) => r.order)).toEqual([2, 3]);
  });
});

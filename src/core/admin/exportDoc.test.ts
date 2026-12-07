import { describe, expect, it } from "vitest";
import { docTypes, documents } from "../../../fixtures/authoring";
import { instructorFees } from "../../../fixtures/authoring/instructorFees";
import { FICTIONAL_PII, rawContent } from "../../../fixtures/lib/markup";
import { encodeVector, parseDataFile } from "../dataFile";
import { loc, locOf, ok, p, work } from "./testHelpers";
import type { WorkDoc } from "./types";
import { addField, addMask, candidateKey, candidates } from "./workDoc";
import {
  assembleDataFile,
  defaultSchool,
  exportDocument,
  formatDocId,
  maxDocSerial,
  maskContent,
  recheckPii,
} from "./exportDoc";

const d15 = documents.find((x) => x.id === "d-0015")!;

/** 탐지된 개인정보를 모두 가리고, 탐지하지 않는 이름(강사, 예금주)은 직접 가린 기안 */
function maskedFee(): WorkDoc {
  let d = work(rawContent(instructorFees[0]));
  for (const c of candidates(d).pii) d = ok(addMask(d, c.loc, c.category));
  for (const block of [3, 7]) d = ok(addMask(d, locOf(d, block, FICTIONAL_PII.name), "name"));
  return d;
}

function phoneDoc() {
  return ok(
    addField(
      ok(
        addMask(
          work({ title: "t", body: [p("😀 연락처 010-1234-5678, 금액 1,000원")] }),
          loc(0, 7, 20),
          "phone",
        ),
      ),
      loc(0, 25, 31),
      { kind: "amount", label: "금액", fill: "input" },
    ),
  );
}

describe("maskContent", () => {
  it("탐지된 개인정보와 이름을 모두 가리면 1부의 가상 기안 본문과 같다", () => {
    const masked = maskContent(maskedFee());
    expect(masked.ok && masked.content.body).toEqual(d15.body);
  });
  it("가림 뒤의 강조 위치를 길이 차이만큼 옮긴다(이모지 포함)", () => {
    const r = maskContent(phoneDoc());
    expect(r.ok && r.content.body![0]).toEqual(p("😀 연락처 [전화번호], 금액 1,000원"));
    expect(r.ok && r.content.fields[0].spans[0]).toEqual({
      in: "body",
      block: 0,
      start: 18,
      end: 24,
    });
    expect(r.ok && r.content.masks).toEqual([
      { in: "body", block: 0, start: 7, end: 13, category: "phone" },
    ]);
  });
  it("가릴 부분과 강조 항목이 겹치면 막는다", () => {
    const e = phoneDoc();
    const r = maskContent({ ...e, fields: [{ ...e.fields[0], spans: [loc(0, 10, 25)] }] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.messages[0]).toBe(
      "「t」에서 가릴 부분과 강조 항목이 겹칩니다. (본문 1번째 항목)",
    );
    expect(!r.ok && r.messages.length).toBeGreaterThan(1);
  });
  it("이미 표지인 위치를 같은 표지로 바꿔도 결과가 같다", () => {
    const c = {
      title: "t",
      body: [p("연락처 [전화번호] 금액 1,000원")],
      fields: [],
      masks: [{ in: "body" as const, block: 0, start: 4, end: 10, category: "phone" as const }],
      dismissed: [],
    };
    const r = maskContent(c);
    expect(r.ok && r.content.body).toEqual(c.body);
    expect(r.ok && r.content.masks).toEqual(c.masks);
  });
  it("제목의 가림도 적용한다", () => {
    const d = ok(
      addMask(
        work({ title: "홍길동 강사", body: null }),
        { in: "title", start: 0, end: 3 },
        "name",
      ),
    );
    const r = maskContent(d);
    expect(r.ok && r.content.title).toBe("○○○ 강사");
  });
});

describe("exportDocument", () => {
  const typeIds = new Set(docTypes.map((t) => t.id));
  const base = (): WorkDoc => ({
    ...maskedFee(),
    id: "d-0015",
    reviewed: true,
    typeId: docTypes[0].id,
    docNumber: "가-1",
    schoolYear: 2024,
  });

  it("검수를 마치고 유형이 있으면 데이터 파일용 기안을 만든다", () => {
    const r = exportDocument(base(), typeIds);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.doc).sort()).toEqual([
      "body",
      "docNumber",
      "fields",
      "id",
      "masks",
      "schoolYear",
      "title",
      "typeId",
    ]);
    expect(r.doc.body).toEqual(d15.body);
  });
  it("검수 전이거나 유형이 없으면 막는다", () => {
    const d = base();
    const t = d.title;
    expect(exportDocument({ ...d, reviewed: false }, typeIds)).toEqual({
      ok: false,
      messages: [`「${t}」은 아직 검수를 마치지 않았습니다.`],
    });
    expect(exportDocument({ ...d, typeId: undefined }, typeIds)).toEqual({
      ok: false,
      messages: [`「${t}」의 기안 유형을 지정해 주세요.`],
    });
    expect(exportDocument({ ...d, typeId: "없는유형" }, typeIds)).toEqual({
      ok: false,
      messages: [`「${t}」의 기안 유형을 지정해 주세요.`],
    });
  });
});

describe("assembleDataFile", () => {
  it("조립한 파일은 1부의 검증을 통과하고 remoteHost는 넣지 않는다", () => {
    const e = exportDocument(
      { ...maskedFee(), id: "d-0015", reviewed: true, typeId: docTypes[0].id },
      new Set(docTypes.map((t) => t.id)),
    );
    expect(e.ok).toBe(true);
    if (!e.ok) return;
    const file = assembleDataFile({
      school: "가상고등학교",
      dataVersion: "2026-11",
      createdAt: "2026-11-29T09:00:00+09:00",
      docTypes,
      documents: [
        { ...e.doc, vector: encodeVector(new Float32Array(384).fill(1 / Math.sqrt(384))) },
      ],
    });
    expect(Object.keys(file.embedding).sort()).toEqual([
      "dim",
      "dtype",
      "encoding",
      "model",
      "textRule",
    ]);
    expect(file.format).toBe("gian-data");
    const parsed = parseDataFile(JSON.parse(JSON.stringify(file)));
    expect(parsed.ok).toBe(true);
  });
});

describe("번호와 학교 이름", () => {
  it("maxDocSerial, formatDocId", () => {
    expect(maxDocSerial(["d-0036", "x-9", "d-0100"])).toBe(100);
    expect(maxDocSerial([])).toBe(0);
    expect(formatDocId(37)).toBe("d-0037");
    expect(formatDocId(12345)).toBe("d-12345");
  });
  it("defaultSchool", () => {
    expect(defaultSchool(["가상고등학교-1", "가상고등학교-2", "학생자치부-3"])).toBe(
      "가상고등학교",
    );
    expect(defaultSchool(["없음"])).toBeNull();
    expect(defaultSchool([])).toBeNull();
  });
});

describe("recheckPii", () => {
  it("가린 뒤 남은 개인정보를 찾고, piiCleared에 있으면 뺀다", () => {
    const d: WorkDoc = {
      ...work({ title: "t", body: [p("연락처 010-9999-0000")] }),
      dismissed: ["무시됨"],
    };
    const masked = maskContent(d);
    expect(masked.ok).toBe(true);
    if (!masked.ok) return;
    const found = recheckPii(d, masked.content);
    expect(found.map((c) => c.text)).toEqual(["010-9999-0000"]);
    expect(recheckPii({ ...d, piiCleared: [candidateKey(found[0])] }, masked.content)).toEqual([]);
  });
});

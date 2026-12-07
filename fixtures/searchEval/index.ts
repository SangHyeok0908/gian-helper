import { EMBEDDING } from "../../src/config";
import type { DataFile, DocType, GianDocument } from "../../src/core/types";
import { docTypes } from "../authoring/index";
import { f, SUBJECT_FIELD, YEAR_FIELD } from "../authoring/types";
import {
  buildContent,
  buildDocument,
  type AuthoredBlock,
  type AuthoredFieldDef,
} from "../lib/markup";
import { authored } from "./documents";

function docType(
  id: string,
  name: string,
  title: string,
  fields: AuthoredFieldDef[],
  body: AuthoredBlock[],
): DocType {
  const built = buildContent({ fields, title, body });
  return { id, name, template: { title: built.title, body: built.body!, fields: built.fields } };
}

const SUBJECT = "{{subject|○○ 사업}}";
const YEAR = "{{schoolYear|0000}}";

export const evalDocTypes: DocType[] = [
  ...docTypes,
  docType(
    "operating-expense",
    "교육운영비 지급 요청",
    `${YEAR}학년도 ${SUBJECT} 교육운영비 지급 요청`,
    [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("useDate", "datetime", "사용 일자"),
      f("audience", "count", "대상"),
      f("amount", "amount", "소요액"),
    ],
    [
      `1. 관련: ${YEAR}학년도 ${SUBJECT} 운영 계획`,
      `2. ${SUBJECT} 운영에 필요한 경비를 다음과 같이 지급하고자 합니다.`,
      "  가. 사용 목적: ○○○○",
      "  나. 사용 일자: {{useDate|0000. 0. 0.(요일)}}",
      "  다. 대상: {{audience|00명}}",
      "  라. 소요액: {{amount|0,000,000원}}",
      {
        table: [
          [
            { text: "품목", header: true },
            { text: "산출 내역", header: true },
            { text: "금액", header: true },
          ],
          ["○○", "0,000원 × 00명", "000,000원"],
          [{ text: "합계", colSpan: 2 }, "{{amount|0,000,000원}}"],
        ],
      },
      "  마. 재원: 학교회계 교육운영비",
      "붙임  견적서 1부.  끝.",
    ],
  ),
  docType(
    "meeting-expense",
    "업무추진비 지급 요청",
    `${YEAR}학년도 ${SUBJECT} 협의회 업무추진비 지급 요청`,
    [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "일시"),
      f("place", "text", "장소"),
      f("count", "count", "참석 인원"),
      f("amount", "amount", "소요액"),
    ],
    [
      `1. 관련: ${YEAR}학년도 ${SUBJECT} 운영 계획`,
      `2. ${SUBJECT} 운영을 위한 협의회를 다음과 같이 실시하고 경비를 지급하고자 합니다.`,
      "  가. 일시: {{datetime|0000. 0. 0.(요일) 00:00~00:00}}",
      "  나. 장소: {{place|○○}}",
      "  다. 참석 인원: {{count|00명}}",
      "  라. 협의 내용: ○○○○",
      "  마. 소요액: {{amount|000,000원}}",
      "  바. 재원: 학교회계 목적사업업무추진비",
      "붙임  협의회 참석자 명단 1부.  끝.",
    ],
  ),
];

export const evalDocuments: GianDocument[] = authored.map(buildDocument);

export function assembleEvalDataFile(vectors: string[]): DataFile {
  if (vectors.length !== evalDocuments.length)
    throw new Error(`expected ${evalDocuments.length} vectors, got ${vectors.length}`);
  return {
    format: "gian-data",
    formatVersion: 1,
    dataVersion: "2026-12",
    school: "가상고등학교",
    createdAt: "2026-12-07T09:00:00+09:00",
    embedding: {
      model: EMBEDDING.model,
      dtype: EMBEDDING.dtype,
      dim: EMBEDDING.dim,
      encoding: "base64-float32le",
      textRule: EMBEDDING.textRule,
    },
    docTypes: evalDocTypes,
    documents: evalDocuments.map((d, i) => ({ ...d, vector: vectors[i] })),
  };
}

import { EMBEDDING } from "../../src/config";
import type { DataFile, DocType, GianDocument } from "../../src/core/types";
import {
  buildContent,
  buildDocument,
  type AuthoredBlock,
  type AuthoredFieldDef,
} from "../lib/markup";
import { eventPlans } from "./eventPlans";
import { instructorFees } from "./instructorFees";
import { resultReports } from "./resultReports";
import { f, SUBJECT_FIELD, YEAR_FIELD } from "./types";

const PLACEHOLDER = {
  datetime: "0000. 0. 0.(요일) 00:00~00:00",
  count: "00명",
  amount: "0,000,000원",
  place: "○○실",
};

function docType(
  id: string,
  name: string,
  title: string,
  fields: AuthoredFieldDef[],
  body: AuthoredBlock[],
): DocType {
  const {
    body: built,
    fields: builtFields,
    title: builtTitle,
  } = buildContent({ fields, title, body });
  return { id, name, template: { title: builtTitle, body: built!, fields: builtFields } };
}

export const docTypes: DocType[] = [
  docType(
    "event-plan",
    "운영 계획",
    "{{schoolYear|0000}}학년도 {{subject|○○ 행사}} 운영 계획",
    [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "일시"),
      f("audience", "count", "대상"),
      f("place", "text", "장소"),
      f("budget", "amount", "소요 예산"),
    ],
    [
      "1. 관련: {{schoolYear|0000}}학년도 학교교육계획",
      "2. {{subject|○○ 행사}} 운영을 다음과 같이 추진하고자 합니다.",
      "  가. 목적: ○○○○ 역량 신장",
      `  나. 일시: {{datetime|${PLACEHOLDER.datetime}}}`,
      `  다. 대상: {{audience|${PLACEHOLDER.count}}}`,
      `  라. 장소: {{place|${PLACEHOLDER.place}}}`,
      `  마. 소요 예산: {{budget|${PLACEHOLDER.amount}}}`,
      {
        table: [
          [
            { text: "항목", header: true },
            { text: "산출 내역", header: true },
            { text: "금액", header: true },
          ],
          ["○○비", "0,000원 × 00명", "000,000원"],
          [{ text: "합계", colSpan: 2 }, `{{budget|${PLACEHOLDER.amount}}}`],
        ],
      },
      "  바. 담당 교사: ○○○",
      "붙임  운영 계획서 1부.  끝.",
    ],
  ),
  docType(
    "instructor-fee",
    "강사 수당 지급 품의",
    "{{schoolYear|0000}}학년도 {{subject|○○ 행사}} 외부 강사 수당 지급 품의",
    [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "강의 일시"),
      f("audience", "count", "수강 대상"),
      f("fee", "amount", "지급액"),
    ],
    [
      "1. 관련: {{schoolYear|0000}}학년도 {{subject|○○ 행사}} 운영 계획",
      "2. 위와 관련하여 {{subject|○○ 행사}} 운영에 참여한 강사의 수당을 다음과 같이 지급하고자 합니다.",
      `  가. 강의 일시: {{datetime|${PLACEHOLDER.datetime}}}`,
      "  나. 강사: ○○○ (소속 ○○○○)",
      `  다. 수강 대상: {{audience|${PLACEHOLDER.count}}}`,
      `  라. 지급액: {{fee|${PLACEHOLDER.amount}}}`,
      {
        table: [
          [
            { text: "구분", header: true },
            { text: "산출 내역", header: true },
            { text: "금액", header: true },
          ],
          ["강사 수당", "00,000원 × 0시간", "000,000원"],
          [{ text: "합계", colSpan: 2 }, `{{fee|${PLACEHOLDER.amount}}}`],
        ],
      },
      "  마. 재원: 학교회계 ○○비",
      "붙임  강사 이력서 및 강의 확인서 1부.  끝.",
    ],
  ),
  docType(
    "result-report",
    "결과 보고",
    "{{schoolYear|0000}}학년도 {{subject|○○ 행사}} 운영 결과 보고",
    [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "운영 일시"),
      f("count", "count", "참여 인원"),
      f("spent", "amount", "집행액"),
    ],
    [
      "1. 관련: {{schoolYear|0000}}학년도 {{subject|○○ 행사}} 운영 계획",
      "2. 위와 관련하여 {{subject|○○ 행사}} 운영 결과를 다음과 같이 보고합니다.",
      `  가. 운영 일시: {{datetime|${PLACEHOLDER.datetime}}}`,
      `  나. 참여 인원: {{count|${PLACEHOLDER.count}}}`,
      `  다. 집행액: {{spent|${PLACEHOLDER.amount}}}`,
      "  라. 주요 성과: ○○○○",
      "  마. 개선할 점: ○○○○",
      "붙임  활동 사진 및 만족도 조사 결과 1부.  끝.",
    ],
  ),
];

export const documents: GianDocument[] = [...eventPlans, ...instructorFees, ...resultReports].map(
  buildDocument,
);

export function assembleDataFile(vectors: string[]): DataFile {
  if (vectors.length !== documents.length)
    throw new Error(`expected ${documents.length} vectors, got ${vectors.length}`);
  return {
    format: "gian-data",
    formatVersion: 1,
    dataVersion: "2026-11",
    school: "가상고등학교",
    createdAt: "2026-11-25T09:00:00+09:00",
    embedding: {
      model: EMBEDDING.model,
      dtype: EMBEDDING.dtype,
      dim: EMBEDDING.dim,
      encoding: "base64-float32le",
      textRule: EMBEDDING.textRule,
    },
    docTypes,
    documents: documents.map((d, i) => ({ ...d, vector: vectors[i] })),
  };
}

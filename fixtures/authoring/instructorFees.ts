import type { AuthoredBlock, AuthoredDoc } from "../lib/markup";
import { events } from "./eventPlans";
import {
  dateText,
  docId,
  f,
  LETTERS,
  shiftedIso,
  SUBJECT_FIELD,
  won,
  YEAR_FIELD,
  type EventSpec,
} from "./types";

const FEE_ORDER = [
  "career24",
  "career25",
  "code24",
  "code25",
  "hack25",
  "read24",
  "read25",
  "essay24",
  "job25",
  "sci24",
  "club25",
  "parent25",
];
const NO_BODY = new Set(["essay24"]);

function feeDoc(e: EventSpec, n: number): AuthoredDoc {
  const y = e.year;
  const { affil, hours, rate, trip } = e.instructor;
  const pay = hours * rate;
  const fee = won(pay + trip);
  const base = {
    id: docId(n),
    schoolYear: y,
    typeId: "instructor-fee",
    department: e.dept,
    producedOn: shiftedIso(e, 3),
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "강의 일시"),
      f("audience", "count", "수강 대상"),
      f("affil", "text", "강사 소속"),
      f("fee", "amount", "지급액"),
    ],
    title: `{{schoolYear|${y}}}학년도 {{subject|${e.subject}}} ${e.feeTitle}`,
  };
  if (NO_BODY.has(e.key)) return { ...base, docNumber: `${e.dept}-${2400 + n}`, body: null };
  const lines = [
    `강의 일시: {{datetime|${dateText(e)}}}`,
    `강사: [[name]] ({{affil|${affil}}}), 연락처 [[phone]]`,
    `수강 대상: {{audience|${e.audience}}}`,
    `지급액: {{fee|${fee}}}`,
    "지급 계좌: [[account]] (예금주 [[name]])",
    `재원: ${e.fund}`,
  ];
  const rows: AuthoredBlock = {
    table: [
      [
        { text: "구분", header: true },
        { text: "산출 내역", header: true },
        { text: "금액", header: true },
      ],
      ["강사 수당", `${won(rate)} × ${hours}시간`, won(pay)],
      ...(trip ? [["교통비", "실비 정액 지급", won(trip)]] : []),
      [{ text: "합계", colSpan: 2 }, `{{fee|${fee}}}`],
    ],
  };
  return {
    ...base,
    body: [
      `1. 관련: {{schoolYear|${y}}}학년도 {{subject|${e.subject}}} 운영 계획`,
      `2. 위와 관련하여 {{subject|${e.subject}}} 운영에 참여한 강사의 수당을 다음과 같이 지급하고자 합니다.`,
      ...lines.slice(0, 4).map((l, i) => `  ${LETTERS[i]}. ${l}`),
      rows,
      ...lines.slice(4).map((l, i) => `  ${LETTERS[i + 4]}. ${l}`),
      "붙임  강사 이력서 및 강의 확인서 1부.  끝.",
    ],
  };
}

export const instructorFees: AuthoredDoc[] = FEE_ORDER.map((k, i) => feeDoc(events[k], 15 + i));

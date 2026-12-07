import type { AuthoredDoc } from "../lib/markup";
import { events } from "./eventPlans";
import {
  dateText,
  docId,
  f,
  itemAmount,
  LETTERS,
  shiftedIso,
  SUBJECT_FIELD,
  total,
  won,
  YEAR_FIELD,
  type EventSpec,
} from "./types";

const REPORT_ORDER = [
  "career24",
  "career25",
  "code24",
  "code25",
  "hack25",
  "read25",
  "sci24",
  "club24",
  "parent25",
  "sport24",
];
const NO_BODY = new Set(["sport24"]);

function reportDoc(e: EventSpec, n: number): AuthoredDoc {
  const y = e.year;
  const base = {
    id: docId(n),
    schoolYear: y,
    typeId: "result-report",
    department: e.dept,
    producedOn: shiftedIso(e, 7),
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "운영 일시"),
      f("count", "count", "참여 인원"),
      f("place", "text", "장소"),
      f("spent", "amount", "집행액"),
    ],
    title: `{{schoolYear|${y}}}학년도 {{subject|${e.subject}}} 운영 결과 보고`,
  };
  if (NO_BODY.has(e.key)) return { ...base, docNumber: `${e.dept}-${3100 + n}`, body: null };
  const actualItems = e.items.map((i) => ({
    label: i.label,
    planned: itemAmount(i),
    spent: Math.round((itemAmount(i) * e.ratio) / 1000) * 1000,
  }));
  const planned = total(e.items);
  const spent = actualItems.reduce((s, i) => s + i.spent, 0);
  const lines = [
    `운영 일시: {{datetime|${dateText(e)}}}`,
    `참여 인원: {{count|${e.actual}}}`,
    `장소: {{place|${e.place}}}`,
    `집행액: {{spent|${won(spent)}}}`,
    `주요 성과: ${e.achievement}`,
    `개선할 점: ${e.improvement}`,
  ];
  return {
    ...base,
    body: [
      `1. 관련: {{schoolYear|${y}}}학년도 {{subject|${e.subject}}} 운영 계획`,
      `2. 위와 관련하여 {{subject|${e.subject}}} 운영 결과를 다음과 같이 보고합니다.`,
      ...lines.map((l, i) => `  ${LETTERS[i]}. ${l}`),
      {
        table: [
          [
            { text: "항목", header: true },
            { text: "계획액", header: true },
            { text: "집행액", header: true },
          ],
          ...actualItems.map((i) => [i.label, won(i.planned), won(i.spent)]),
          ["합계", won(planned), `{{spent|${won(spent)}}}`],
          [{ text: "집행 잔액은 학교회계로 반납함", colSpan: 2 }, won(planned - spent)],
        ],
      },
      "붙임  활동 사진 및 만족도 조사 결과 1부.  끝.",
    ],
  };
}

export const resultReports: AuthoredDoc[] = REPORT_ORDER.map((k, i) =>
  reportDoc(events[k], 27 + i),
);

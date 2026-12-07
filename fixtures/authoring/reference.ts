import type { AuthoredDoc } from "../lib/markup";

export const hackathon: AuthoredDoc = {
  id: "d-0001",
  schoolYear: 2025,
  typeId: "event-plan",
  department: "창의융합부",
  producedOn: "2025-09-01",
  fields: [
    { key: "schoolYear", kind: "schoolYear", label: "학년도", fill: "auto" },
    { key: "subject", kind: "subject", label: "행사명", fill: "input" },
    { key: "datetime", kind: "datetime", label: "일시", fill: "input" },
    { key: "audience", kind: "count", label: "대상", fill: "input" },
    { key: "budget", kind: "amount", label: "소요 예산", fill: "input" },
  ],
  title: "{{schoolYear|2025}}학년도 2학기 {{subject|AI 해커톤}} 운영 계획",
  body: [
    "1. 관련: {{schoolYear|2025}}학년도 학교교육계획",
    "{{schoolYear|2025}}학년도 2학기 {{subject|AI 해커톤}}을 다음과 같이 운영하고자 합니다.",
    "  가. 일시: {{datetime|2025. 9. 12.(금) 13:00~17:00}}",
    "  나. 대상: {{audience|1~2학년 희망 학생 40명}}",
    "  다. 장소: AI 융합교실",
    "  라. 소요 예산: {{budget|1,200,000원}}",
    {
      table: [
        [
          { text: "항목", header: true },
          { text: "산출 내역", header: true },
          { text: "금액", header: true },
        ],
        ["간식비", "5,000원 × 40명", "200,000원"],
        ["운영비", "재료 및 시상", "1,000,000원"],
        [{ text: "합계", colSpan: 2 }, "{{budget|1,200,000원}}"],
      ],
    },
    "  마. 담당 교사: [[name]]",
    "붙임  운영 계획서 1부.  끝.",
  ],
};

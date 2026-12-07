import { f, LETTERS, SUBJECT_FIELD, WEEKDAYS, won, YEAR_FIELD } from "../authoring/types";
import type { AuthoredBlock, AuthoredDoc } from "../lib/markup";
import { programs, type ProgramSpec } from "./programs";
import { titleOf, type EvalTypeId } from "./titles";

export type { EvalTypeId } from "./titles";

const TYPE_NAMES: Record<EvalTypeId, string> = {
  "event-plan": "운영 계획",
  "result-report": "운영 결과 보고",
  "instructor-fee": "강사 수당 지급 품의",
  "operating-expense": "교육운영비 지급 요청",
  "meeting-expense": "업무추진비 지급 요청",
};
const NO_BODY_EVERY = 17; // 이 간격의 문서는 목록에만 있고 본문이 없다

const dayText = (y: number, m: number, d: number): string =>
  `${y}. ${m}. ${d}.(${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
const iso = (y: number, m: number, d: number): string =>
  new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const lettered = (lines: string[], from = 0): string[] =>
  lines.map((l, i) => `  ${LETTERS[from + i]}. ${l}`);
const head = (cells: string[]) => cells.map((text) => ({ text, header: true }));

interface Draft {
  typeId: EvalTypeId;
  spec: ProgramSpec;
  month: number;
  day: number;
  item?: string;
  topic?: string;
  fields: AuthoredDoc["fields"];
  body: (related: string, subject: string) => AuthoredBlock[];
}

function planDraft(e: ProgramSpec): Draft {
  const [y, m, d] = e.date;
  const sum = won(e.expenses.reduce((s, x) => s + x.unit * x.qty, 0));
  return {
    typeId: "event-plan",
    spec: e,
    month: m,
    day: Math.max(1, d - 14),
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "일시"),
      f("audience", "count", "대상"),
      f("place", "text", "장소"),
      f("budget", "amount", "소요 예산"),
    ],
    body: (_related, s) => [
      `1. 관련: {{schoolYear|${y}}}학년도 학교교육계획`,
      `2. ${s} 운영을 다음과 같이 추진하고자 합니다.`,
      ...lettered([
        `목적: ${e.purpose}`,
        `일시: {{datetime|${dayText(y, m, d)} ${e.time}}}`,
        `대상: {{audience|${e.audience}}}`,
        `장소: {{place|${e.place}}}`,
        `주요 활동: ${e.activities}`,
        `소요 예산: {{budget|${sum}}}`,
      ]),
      {
        table: [
          head(["항목", "산출 내역", "금액"]),
          ...e.expenses.map((x) => [
            x.item,
            `${won(x.unit)} × ${x.qty}${x.unitLabel}`,
            won(x.unit * x.qty),
          ]),
          [{ text: "합계", colSpan: 2 }, `{{budget|${sum}}}`],
        ],
      },
      "  사. 담당 교사: [[name]]",
      "붙임  운영 계획서 1부.  끝.",
    ],
  };
}

function resultDraft(e: ProgramSpec): Draft {
  const [y, m, d] = e.date;
  const r = e.result!;
  const planned = e.expenses.reduce((s, x) => s + x.unit * x.qty, 0);
  const spent = Math.round((planned * 0.96) / 1000) * 1000;
  return {
    typeId: "result-report",
    spec: e,
    month: m,
    day: Math.min(28, d + 7),
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "운영 일시"),
      f("count", "count", "참여 인원"),
      f("place", "text", "장소"),
      f("spent", "amount", "집행액"),
    ],
    body: (related, s) => [
      related,
      `2. 위와 관련하여 ${s} 운영 결과를 다음과 같이 보고합니다.`,
      ...lettered([
        `운영 일시: {{datetime|${dayText(y, m, d)} ${e.time}}}`,
        `참여 인원: {{count|${r.actual}}}`,
        `장소: {{place|${e.place}}}`,
        `운영 내용: ${e.activities}`,
        `주요 성과: ${r.achievement}`,
        `개선할 점: ${r.improvement}`,
        `집행액: {{spent|${won(spent)}}}`,
      ]),
      {
        table: [
          head(["구분", "계획액", "집행액"]),
          ["합계", won(planned), `{{spent|${won(spent)}}}`],
          [{ text: "집행 잔액은 학교회계로 반납함", colSpan: 2 }, won(planned - spent)],
        ],
      },
      "붙임  활동 사진 및 만족도 조사 결과 1부.  끝.",
    ],
  };
}

function feeDraft(e: ProgramSpec): Draft {
  const [y, m, d] = e.date;
  const { affil, hours, rate, trip } = e.instructor!;
  const pay = hours * rate;
  const fee = won(pay + trip);
  return {
    typeId: "instructor-fee",
    spec: e,
    month: m,
    day: Math.min(28, d + 3),
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "강의 일시"),
      f("audience", "count", "수강 대상"),
      f("affil", "text", "강사 소속"),
      f("fee", "amount", "지급액"),
    ],
    body: (related, s) => [
      related,
      `2. 위와 관련하여 ${s} 운영에 참여한 강사의 수당을 다음과 같이 지급하고자 합니다.`,
      ...lettered([
        `강의 일시: {{datetime|${dayText(y, m, d)} ${e.time}}}`,
        `강의 내용: ${e.activities}`,
        `강사: [[name]] ({{affil|${affil}}}), 연락처 [[phone]]`,
        `수강 대상: {{audience|${e.audience}}}`,
        `지급액: {{fee|${fee}}}`,
      ]),
      {
        table: [
          head(["구분", "산출 내역", "금액"]),
          ["강사 수당", `${won(rate)} × ${hours}시간`, won(pay)],
          ...(trip ? [["교통비", "실비 정액 지급", won(trip)]] : []),
          [{ text: "합계", colSpan: 2 }, `{{fee|${fee}}}`],
        ],
      },
      ...lettered(["지급 계좌: [[account]] (예금주 [[name]])", "재원: 학교회계 일반운영비"], 5),
      "붙임  강사 이력서 및 강의 확인서 1부.  끝.",
    ],
  };
}

function expenseDraft(e: ProgramSpec, x: ProgramSpec["expenses"][number], i: number): Draft {
  const y = e.year;
  const day = 5 + ((i * 7 + x.month) % 20);
  const amount = won(x.unit * x.qty);
  return {
    typeId: "operating-expense",
    spec: e,
    month: x.month,
    day,
    item: x.item,
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("useDate", "datetime", "사용 일자"),
      f("audience", "count", "대상"),
      f("amount", "amount", "소요액"),
    ],
    body: (related, s) => [
      related,
      `2. ${s} 운영에 필요한 ${x.item} 경비를 다음과 같이 지급하고자 합니다.`,
      ...lettered([
        `사용 목적: ${e.purpose}`,
        `사용 일자: {{useDate|${dayText(y, x.month, day)}}}`,
        `대상: {{audience|${e.audience}}}`,
        `소요액: {{amount|${amount}}}`,
      ]),
      {
        table: [
          head(["품목", "산출 내역", "금액"]),
          [x.item, `${won(x.unit)} × ${x.qty}${x.unitLabel}`, amount],
          [{ text: "합계", colSpan: 2 }, `{{amount|${amount}}}`],
        ],
      },
      ...lettered(["재원: 학교회계 교육운영비", "지급 방법: 학교 법인카드 결제"], 4),
      "붙임  견적서 1부.  끝.",
    ],
  };
}

function meetingDraft(e: ProgramSpec, x: ProgramSpec["meetings"][number], i: number): Draft {
  const y = e.year;
  const day = 3 + ((i * 11 + x.month * 2) % 24);
  const amount = won(x.amount);
  return {
    typeId: "meeting-expense",
    spec: e,
    month: x.month,
    day,
    topic: x.topic,
    fields: [
      YEAR_FIELD,
      SUBJECT_FIELD,
      f("datetime", "datetime", "일시"),
      f("place", "text", "장소"),
      f("count", "count", "참석 인원"),
      f("amount", "amount", "소요액"),
    ],
    body: (related, s) => [
      related,
      `2. ${s} 운영을 위한 협의회를 다음과 같이 실시하고 경비를 지급하고자 합니다.`,
      ...lettered([
        `일시: {{datetime|${dayText(y, x.month, day)} 16:40~18:00}}`,
        `장소: {{place|${x.place}}}`,
        `참석 인원: {{count|${x.people}명}}`,
        `협의 내용: ${x.topic}`,
        `소요액: {{amount|${amount}}} (1인당 ${won(Math.round(x.amount / x.people))} × ${x.people}명)`,
        "재원: 학교회계 목적사업업무추진비",
      ]),
      "붙임  협의회 참석자 명단 1부.  끝.",
    ],
  };
}

function draftsOf(e: ProgramSpec): Draft[] {
  return [
    ...(e.plan ? [planDraft(e)] : []),
    ...e.expenses.map((x, i) => expenseDraft(e, x, i)),
    ...e.meetings.map((x, i) => meetingDraft(e, x, i)),
    ...(e.instructor ? [feeDraft(e)] : []),
    ...(e.result ? [resultDraft(e)] : []),
  ];
}

const perType = new Map<EvalTypeId, number>();
const built = programs.flatMap(draftsOf).map((d, i) => {
  const n = i + 1;
  const k = perType.get(d.typeId) ?? 0;
  perType.set(d.typeId, k + 1);
  const e = d.spec;
  const subject = `{{subject|${e.subject}}}`;
  const related = `1. 관련: {{schoolYear|${e.year}}}학년도 ${subject} 운영 계획`;
  const id = `e-${String(n).padStart(4, "0")}`;
  const noBody = n % NO_BODY_EVERY === 0;
  const doc: AuthoredDoc = {
    id,
    schoolYear: e.year,
    typeId: d.typeId,
    department: e.dept,
    producedOn: iso(e.year, d.month, d.day),
    fields: d.fields,
    title: titleOf(d.typeId, n, k, { spec: e, month: d.month, item: d.item, topic: d.topic }),
    body: noBody ? null : d.body(related, subject),
    ...(noBody ? { docNumber: `${e.dept}-${1000 + n}` } : {}),
  };
  return { doc, key: `${e.program}:${d.typeId}`, spec: e, typeId: d.typeId };
});

export const authored: AuthoredDoc[] = built.map((b) => b.doc);
export const groupKeyOf: Record<string, string> = Object.fromEntries(
  built.map((b) => [b.doc.id, b.key]),
);

export interface EvalGroup {
  key: string;
  program: string;
  typeId: EvalTypeId;
  area: string;
  subject: string;
  docIds: string[];
  summary: string;
}
export const groups: EvalGroup[] = (() => {
  const byKey = new Map<
    string,
    { first: (typeof built)[number]; docIds: string[]; years: Set<number> }
  >();
  for (const b of built) {
    const g = byKey.get(b.key) ?? { first: b, docIds: [], years: new Set<number>() };
    g.docIds.push(b.doc.id);
    g.years.add(b.spec.year);
    byKey.set(b.key, g);
  }
  return [...byKey.entries()].map(([key, g]) => ({
    key,
    program: g.first.spec.program,
    typeId: g.first.typeId,
    area: g.first.spec.area,
    subject: g.first.spec.subject,
    docIds: g.docIds,
    summary: `${g.first.spec.subject} / ${TYPE_NAMES[g.first.typeId]} / ${[...g.years].sort().join(", ")} / ${g.docIds.length}건`,
  }));
})();

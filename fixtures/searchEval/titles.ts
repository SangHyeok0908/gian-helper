import type { ProgramSpec } from "./programs";

export type EvalTypeId =
  "event-plan" | "result-report" | "instructor-fee" | "operating-expense" | "meeting-expense";

interface TitleParts {
  spec: ProgramSpec;
  month: number;
  item?: string;
  topic?: string;
}
type Variant = (p: TitleParts, subject: string) => string;

const semester = (month: number): number => (month >= 3 && month <= 8 ? 1 : 2);

// 유형마다 제목 형식을 여러 가지로 둔다. 본보기는 docs/한-기안자의-기안-목록-분석.md의 분포이다.
const VARIANTS: Record<EvalTypeId, Variant[]> = {
  "event-plan": [
    (_p, s) => `${s} 운영 계획`,
    (_p, s) => `${s} 실시 계획`,
    (p, s) => `${semester(p.month)}학기 ${s} 운영 계획(안)`,
    (_p, s) => `${s} 추진 계획 수립`,
  ],
  "result-report": [
    (_p, s) => `${s} 운영 결과 보고`,
    (_p, s) => `${s} 결과 보고서 제출`,
    (p, s) => `${semester(p.month)}학기 ${s} 운영 결과 및 정산 보고`,
    (_p, s) => `${s} 실시 결과 보고`,
  ],
  "instructor-fee": [
    (_p, s) => `${s} 외부 강사 수당 지급 품의`,
    (_p, s) => `${s} 강사료 지급요청`,
    (p, s) => `${p.month}월 ${s} 강사 수당 지급 요청`,
    (_p, s) => `${s} 강사비 운영수당 지급요청`,
  ],
  "operating-expense": [
    (p, s) => `${s} ${p.item} 교육운영비 지급요청`,
    (p, s) => `${p.month}월 ${s} 교육운영비 지급 요청`,
    (_p, s) => `${s} 운영 교육운영비 지급요청`,
    (p, s) => `${s} 활동 ${p.item} 구입비 지급 요청`,
  ],
  "meeting-expense": [
    (_p, s) => `${s} 운영 교사 협의회 업무추진비 지급요청`,
    (p, s) => `${p.month}월 ${s} 협의회비 지급 요청`,
    (_p, s) => `${s} 담당자 협의회 목적사업업무추진비 지급요청`,
  ],
};

/** n은 문서의 순번, k는 같은 유형 안에서의 순번이다. 무작위를 쓰지 않아서 결과가 항상 같다. */
export function titleOf(typeId: EvalTypeId, n: number, k: number, parts: TitleParts): string {
  const year = `{{schoolYear|${parts.spec.year}}}`;
  const prefix = n % 2 === 0 ? `${year}학년도 ` : `${year} `;
  const variants = VARIANTS[typeId];
  return prefix + variants[k % variants.length](parts, `{{subject|${parts.spec.subject}}}`);
}

import type { FieldKind, Loc, MaskCategory } from "../../core/types";

export const KIND_LABELS: Record<FieldKind, string> = {
  schoolYear: "학년도",
  subject: "주제",
  datetime: "일시",
  amount: "금액",
  count: "인원",
  text: "글자",
};
export const MASK_LABELS: Record<MaskCategory, string> = {
  name: "이름",
  phone: "전화번호",
  account: "계좌번호",
  email: "이메일",
  rrn: "주민등록번호",
  address: "주소",
};
export const FIELD_KINDS = Object.keys(KIND_LABELS) as FieldKind[];
export const MASK_CATEGORIES = Object.keys(MASK_LABELS) as MaskCategory[];

/** Where a location sits, in words: 제목, 본문 3번째 줄, 본문 7번째 표 2줄 1칸. */
export function locLabel(loc: Loc): string {
  if (loc.in === "title") return "제목";
  return loc.cell
    ? `본문 ${loc.block + 1}번째 표 ${loc.cell[0] + 1}줄 ${loc.cell[1] + 1}칸`
    : `본문 ${loc.block + 1}번째 줄`;
}

/** An edit outcome a component shows: the rejection message, or null when the edit went through. */
export type EditOutcome = string | null;

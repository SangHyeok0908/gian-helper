export const REGISTER_COLUMNS = ["문서번호", "결재유형", "제목", "기안(접수)자", "결재권자", "등록일자", "연계유형", "공개구분", "공개제한근거", "수신(발신)자", "처리상태", "게시여부", "공람여부", "최초발송일자"] as const;
export type RegisterColumn = (typeof REGISTER_COLUMNS)[number];

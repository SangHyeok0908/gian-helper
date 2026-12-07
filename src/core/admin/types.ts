import type { Block, EmbeddingInfo, Field, Mask } from "../types";
export const REGISTER_COLUMNS = [
  "문서번호",
  "결재유형",
  "제목",
  "기안(접수)자",
  "결재권자",
  "등록일자",
  "연계유형",
  "공개구분",
  "공개제한근거",
  "수신(발신)자",
  "처리상태",
  "게시여부",
  "공람여부",
  "최초발송일자",
] as const;
export type RegisterColumn = (typeof REGISTER_COLUMNS)[number];
export const REQUIRED_COLUMNS: RegisterColumn[] = ["제목", "문서번호", "등록일자"];
export type ColumnMapping = Partial<Record<RegisterColumn, number>>; // 열 이름 → 파일 머리글의 순서
export interface RegisterRowData {
  docNumber: string;
  title: string;
  producedOn: string;
  schoolYear: number;
  cols: Record<RegisterColumn, string>;
}
export interface RegisterRow extends RegisterRowData {
  selected: boolean;
  order: number;
}

export interface MarkedContent {
  title: string;
  body: Block[] | null;
  fields: Field[];
  masks: Mask[];
  dismissed: string[];
}
export type WorkOrigin = "register" | "imported" | "manual";
export interface WorkDoc extends MarkedContent {
  id: string;
  origin: WorkOrigin;
  docNumber?: string;
  producedOn?: string;
  schoolYear: number;
  department?: string;
  typeId?: string;
  linkType?: string; // linkType은 연계유형(검수 화면의 단서)
  piiCleared: string[];
  reviewed: boolean;
  vector?: string; // vector는 불러온 문서의 기존 벡터
}

export interface AdminSettings {
  sensitiveWords: string[];
  school: string;
  dataVersion: string;
  lastDocSerial: number;
  importedEmbedding?: EmbeddingInfo;
}

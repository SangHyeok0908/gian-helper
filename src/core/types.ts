export type FieldKind = "schoolYear" | "subject" | "datetime" | "amount" | "count" | "text";
export type MaskCategory = "name" | "phone" | "account" | "email" | "rrn" | "address";
export interface Cell {
  text: string;
  colSpan?: number;
  rowSpan?: number;
  header?: boolean;
}
export interface ParagraphBlock {
  type: "p";
  text: string;
}
export interface TableBlock {
  type: "table";
  rows: Cell[][];
}
export type Block = ParagraphBlock | TableBlock;
export type UnitRef = { in: "title" } | { in: "body"; block: number; cell?: [number, number] };
export type Loc = UnitRef & { start: number; end: number };
export interface Field {
  key: string;
  kind: FieldKind;
  label: string;
  fill: "auto" | "input";
  original: string;
  spans: Loc[];
}
export type Mask = Loc & { category: MaskCategory };
export interface Content {
  title: string;
  body: Block[] | null;
  fields: Field[];
  masks?: Mask[];
}
export interface GianDocument extends Content {
  id: string;
  docNumber?: string;
  schoolYear: number;
  producedOn?: string;
  department?: string;
  typeId: string;
  vector: string;
}
export interface DocType {
  id: string;
  name: string;
  template: { title: string; body: Block[]; fields: Field[] };
}
export interface EmbeddingInfo {
  model: string;
  dtype: string;
  dim: number;
  encoding: "base64-float32le";
  textRule: string;
}
export interface DataFile {
  format: "gian-data";
  formatVersion: number;
  dataVersion: string;
  school: string;
  createdAt: string;
  embedding: EmbeddingInfo;
  docTypes: DocType[];
  documents: GianDocument[];
}
export interface Draft {
  title: string;
  body: Block[];
}
export const MISSING = "[확인 필요]";
export const MASK_TOKENS: Record<MaskCategory, string> = {
  name: "○○○",
  phone: "[전화번호]",
  account: "[계좌번호]",
  email: "[이메일]",
  rrn: "[주민등록번호]",
  address: "[주소]",
};

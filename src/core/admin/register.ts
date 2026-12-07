import { schoolYearOf } from "../schoolYear";
import { REGISTER_COLUMNS, REQUIRED_COLUMNS } from "./types";
import type { ColumnMapping, RegisterColumn, RegisterRow, RegisterRowData } from "./types";

// BOM이면 UTF-8(BOM 제거), UTF-8로 오류 없이 읽히면 UTF-8, 아니면 euc-kr(K-에듀파인의 CSV는 CP949)
export function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}

// RFC 4180. 끝의 빈 줄은 무시한다. 큰따옴표는 칸의 맨 앞에서만 따옴표 칸을 열고, 칸 중간에서는 글자로 읽는다.
export function parseCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let atStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && atStart) {
      quoted = true;
      atStart = false;
    } else if (c === ",") {
      record.push(field);
      field = "";
      atStart = true;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
      atStart = true;
    } else {
      field += c;
      atStart = false;
    }
  }
  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  while (records.length > 0) {
    const last = records[records.length - 1];
    if (last.length === 1 && last[0] === "") records.pop();
    else break;
  }
  return records;
}

export function suggestMapping(header: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  header.forEach((name, index) => {
    const column = REGISTER_COLUMNS.find((c) => c === name.trim());
    if (column !== undefined && mapping[column] === undefined) mapping[column] = index;
  });
  return mapping;
}

export function missingRequired(m: ColumnMapping): RegisterColumn[] {
  return REQUIRED_COLUMNS.filter((c) => m[c] === undefined);
}

const DATE_PATTERN = /^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})/;

function parseDate(value: string): { iso: string; date: Date } | null {
  const m = DATE_PATTERN.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return { iso: `${m[1]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, date };
}

// 제목의 "○○○○학년도"를 우선하고, 없으면 등록일자로 정한다.
export function schoolYearFromTitle(title: string, producedOn: string): number {
  const m = /(\d{4})학년도/.exec(title);
  if (m) return Number(m[1]);
  const parsed = parseDate(producedOn);
  return parsed ? schoolYearOf(parsed.date) : NaN;
}

// records[0]은 머리글이다. 열의 수가 머리글과 다른 행은 오류로 알리고 건너뛴다.
export function readRegister(
  records: string[][],
  mapping: ColumnMapping,
): { rows: RegisterRowData[]; errors: string[] } {
  const rows: RegisterRowData[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const cell = (record: string[], column: RegisterColumn): string => {
    const index = mapping[column];
    return index === undefined ? "" : (record[index] ?? "");
  };
  const width = records[0]?.length ?? 0;
  records.slice(1).forEach((record, i) => {
    const n = i + 1;
    if (record.length !== width) {
      errors.push(`${n}번째 행: 열의 수가 머리글과 다릅니다.`);
      return;
    }
    const cols = Object.fromEntries(REGISTER_COLUMNS.map((c) => [c, cell(record, c)])) as Record<
      RegisterColumn,
      string
    >;
    const docNumber = cols["문서번호"].trim();
    const title = cols["제목"].trim();
    const date = parseDate(cols["등록일자"]);
    const before = errors.length;
    if (docNumber === "") errors.push(`${n}번째 행: 문서번호가 비어 있습니다.`);
    if (title === "") errors.push(`${n}번째 행: 제목이 비어 있습니다.`);
    if (!date)
      errors.push(`${n}번째 행: 등록일자("${cols["등록일자"]}")를 날짜로 읽을 수 없습니다.`);
    if (errors.length > before || !date || seen.has(docNumber)) return;
    seen.add(docNumber);
    rows.push({
      docNumber,
      title,
      producedOn: date.iso,
      schoolYear: schoolYearFromTitle(title, date.iso),
      cols,
    });
  });
  return { rows, errors };
}

// 문서번호가 이미 있는 행은 건너뛰고, 기존 행은 바꾸지 않는다.
export function mergeRows(
  existing: RegisterRow[],
  incoming: RegisterRowData[],
): { rows: RegisterRow[]; added: RegisterRow[]; duplicates: number } {
  const known = new Set(existing.map((r) => r.docNumber));
  let order = existing.reduce((max, r) => Math.max(max, r.order), -1) + 1;
  const added: RegisterRow[] = [];
  let duplicates = 0;
  for (const data of incoming) {
    if (known.has(data.docNumber)) {
      duplicates++;
      continue;
    }
    known.add(data.docNumber);
    added.push({ ...data, selected: false, order: order++ });
  }
  return { rows: [...existing, ...added], added, duplicates };
}

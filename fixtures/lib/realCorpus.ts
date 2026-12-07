import { decodeText, parseCsv, readRegister, suggestMapping } from "../../src/core/admin/register";
import type { Block } from "../../src/core/types";
import { docNumberFromFileName, odtToContent } from "../../src/input/odt";

/** 실제 기안 한 건. id는 문서번호이고, 본문 파일이 없으면 body는 null이다. */
export interface RealDoc {
  id: string;
  title: string;
  body: Block[] | null;
}
/** invalidRow: 문서번호, 제목, 등록일자 중 하나가 비었거나 열의 수가 다른 행(빈 행 포함) */
export interface Skipped {
  cancelled: number;
  duplicate: number;
  invalidRow: number;
  unreadableBody: number;
  bodyWithoutRow: number;
}

const CANCELLED = "[결재취소]";

export function buildRealCorpus(args: {
  registers: Uint8Array[];
  bodies: { fileName: string; bytes: Uint8Array }[];
}): { docs: RealDoc[]; skipped: Skipped } {
  const skipped: Skipped = {
    cancelled: 0,
    duplicate: 0,
    invalidRow: 0,
    unreadableBody: 0,
    bodyWithoutRow: 0,
  };
  const docs: RealDoc[] = [];
  const byId = new Map<string, RealDoc>();
  const seen = new Set<string>();

  for (const bytes of args.registers) {
    const records = parseCsv(decodeText(bytes));
    if (records.length === 0) continue;
    const mapping = suggestMapping(records[0]);
    // readRegister는 한 파일 안에서 문서번호가 같은 행을 알리지 않고 건너뛰므로, 건수는 여기서 따로 센다.
    const numberAt = mapping["문서번호"];
    const inFile = new Set<string>();
    let repeated = 0;
    for (const record of records.slice(1)) {
      const no = numberAt === undefined ? "" : (record[numberAt] ?? "").trim();
      if (no === "") continue;
      if (inFile.has(no)) repeated++;
      inFile.add(no);
    }
    const { rows } = readRegister(records, mapping);
    skipped.duplicate += repeated;
    skipped.invalidRow += Math.max(0, records.length - 1 - rows.length - repeated);
    for (const row of rows) {
      if (seen.has(row.docNumber)) {
        skipped.duplicate++;
        continue;
      }
      seen.add(row.docNumber);
      if (row.title.includes(CANCELLED)) {
        skipped.cancelled++;
        continue;
      }
      const doc: RealDoc = { id: row.docNumber, title: row.title, body: null };
      docs.push(doc);
      byId.set(doc.id, doc);
    }
  }

  const failed = new Set<string>();
  for (const file of [...args.bodies].sort((a, b) =>
    a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0,
  )) {
    const no = docNumberFromFileName(file.fileName);
    const doc = no === null ? undefined : byId.get(no);
    if (!doc) {
      skipped.bodyWithoutRow++;
      continue;
    }
    if (doc.body !== null) continue;
    try {
      doc.body = odtToContent(file.bytes).body;
      failed.delete(doc.id);
    } catch {
      failed.add(doc.id);
    }
  }
  skipped.unreadableBody = failed.size;
  return { docs, skipped };
}

export function bodyTag(relevant: string[], docs: RealDoc[]): "body" | "title-only" | "mixed" {
  const hasBody = new Map(docs.map((d) => [d.id, d.body !== null]));
  const flags = relevant.map((id) => hasBody.get(id) === true);
  if (flags.every(Boolean)) return "body";
  return flags.some(Boolean) ? "mixed" : "title-only";
}

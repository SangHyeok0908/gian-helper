import { EMBEDDING, SUPPORTED_FORMAT_VERSION } from "../../config";
import { validateContent } from "../dataFile";
import { detectPii, type PiiCandidate } from "../detect/pii";
import {
  MASK_TOKENS,
  type Content,
  type DataFile,
  type DocType,
  type GianDocument,
  type Loc,
  type Mask,
} from "../types";
import { getUnitText, setUnitText, unitKey } from "../units";
import type { MarkedContent, WorkDoc } from "./types";
import { candidateKey } from "./workDoc";

function unitName(loc: Loc): string {
  if (loc.in === "title") return "제목";
  const block = `본문 ${loc.block + 1}번째 항목`;
  return loc.cell ? `${block}의 표 ${loc.cell[0] + 1}줄 ${loc.cell[1] + 1}칸` : block;
}

/** 가릴 부분을 표지로 바꾸고, 같은 글자 단위의 가림·강조 위치를 새 글자 기준으로 다시 계산한다. */
export function maskContent(
  doc: MarkedContent,
): { ok: true; content: Content } | { ok: false; messages: string[] } {
  const messages: string[] = [];
  const quoted = `「${doc.title}」`;
  const byUnit = new Map<string, number[]>();
  doc.masks.forEach((m, i) => byUnit.set(unitKey(m), [...(byUnit.get(unitKey(m)) ?? []), i]));

  let current: { title: string; body: MarkedContent["body"] } = {
    title: doc.title,
    body: doc.body,
  };
  const newMasks: Mask[] = doc.masks.map((m) => ({ ...m }));
  // 단위별로 앞에서부터 (바뀐 위치, 길이 차이)를 모아 둔다.
  const shifts = new Map<string, { start: number; end: number; delta: number }[]>();

  for (const [key, indexes] of byUnit) {
    const order = [...indexes].sort((a, b) => doc.masks[a].start - doc.masks[b].start);
    const ref = doc.masks[order[0]];
    let text: string;
    try {
      text = getUnitText(current, ref);
    } catch {
      continue; // 위치를 찾을 수 없는 가림은 validateContent가 알려 준다.
    }
    let out = "";
    let last = 0;
    let delta = 0;
    const list: { start: number; end: number; delta: number }[] = [];
    for (const i of order) {
      const m = doc.masks[i];
      if (m.start < last || m.start >= m.end || m.end > text.length) {
        if (m.start < last && m.end <= text.length)
          messages.push(`${quoted}에서 가릴 부분끼리 겹칩니다. (${unitName(m)})`);
        continue;
      }
      const token = MASK_TOKENS[m.category];
      out += text.slice(last, m.start) + token;
      last = m.end;
      newMasks[i] = { ...m, start: m.start + delta, end: m.start + delta + token.length };
      list.push({ start: m.start, end: m.end, delta: token.length - (m.end - m.start) });
      delta += token.length - (m.end - m.start);
    }
    out += text.slice(last);
    shifts.set(key, list);
    current = setUnitText(current, ref, out);
  }

  const fields = doc.fields.map((f) => ({
    ...f,
    spans: f.spans.map((s): Loc => {
      const list = shifts.get(unitKey(s)) ?? [];
      let delta = 0;
      for (const m of list) {
        if (s.start < m.end && m.start < s.end) {
          messages.push(`${quoted}에서 가릴 부분과 강조 항목이 겹칩니다. (${unitName(s)})`);
        } else if (m.end <= s.start) {
          delta += m.delta;
        }
      }
      return { ...s, start: s.start + delta, end: s.end + delta };
    }),
  }));

  const content: Content = { title: current.title, body: current.body, fields, masks: newMasks };
  messages.push(...validateContent(content, "").map((e) => e.message));
  return messages.length ? { ok: false, messages } : { ok: true, content };
}

export type ExportCheck =
  { ok: true; doc: Omit<GianDocument, "vector"> } | { ok: false; messages: string[] };

export function exportDocument(doc: WorkDoc, typeIds: Set<string>): ExportCheck {
  const messages: string[] = [];
  const quoted = `「${doc.title}」`;
  if (!doc.reviewed) messages.push(`${quoted}은 아직 검수를 마치지 않았습니다.`);
  if (!doc.typeId || !typeIds.has(doc.typeId))
    messages.push(`${quoted}의 기안 유형을 지정해 주세요.`);
  const masked = maskContent(doc);
  if (!masked.ok) messages.push(...masked.messages);
  if (messages.length || !masked.ok) return { ok: false, messages };
  const { content } = masked;
  return {
    ok: true,
    doc: {
      id: doc.id,
      ...(doc.docNumber !== undefined && { docNumber: doc.docNumber }),
      schoolYear: doc.schoolYear,
      ...(doc.producedOn !== undefined && { producedOn: doc.producedOn }),
      ...(doc.department !== undefined && { department: doc.department }),
      typeId: doc.typeId as string,
      title: content.title,
      body: content.body,
      fields: content.fields,
      masks: content.masks ?? [],
    },
  };
}

/** 가려진 뒤의 글자에 개인정보 탐지를 다시 적용한다. 검수 때의 dismissed는 보지 않고, piiCleared에 있는 후보만 뺀다. */
export function recheckPii(doc: WorkDoc, masked: Content): PiiCandidate[] {
  return detectPii(masked).filter((c) => !doc.piiCleared.includes(candidateKey(c)));
}

export function maxDocSerial(ids: Iterable<string>): number {
  let max = 0;
  for (const id of ids) {
    const m = /^d-(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

export function formatDocId(serial: number): string {
  return `d-${String(serial).padStart(4, "0")}`;
}

export function defaultSchool(docNumbers: string[]): string | null {
  const counts = new Map<string, number>();
  for (const n of docNumbers) {
    const i = n.lastIndexOf("-");
    if (i > 0) counts.set(n.slice(0, i), (counts.get(n.slice(0, i)) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [name, count] of counts) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

export function assembleDataFile(input: {
  school: string;
  dataVersion: string;
  createdAt: string;
  docTypes: DocType[];
  documents: GianDocument[];
}): DataFile {
  return {
    format: "gian-data",
    formatVersion: SUPPORTED_FORMAT_VERSION,
    dataVersion: input.dataVersion,
    school: input.school,
    createdAt: input.createdAt,
    embedding: {
      model: EMBEDDING.model,
      dtype: EMBEDDING.dtype,
      dim: EMBEDDING.dim,
      encoding: "base64-float32le",
      textRule: EMBEDDING.textRule,
    },
    docTypes: input.docTypes,
    documents: input.documents,
  };
}

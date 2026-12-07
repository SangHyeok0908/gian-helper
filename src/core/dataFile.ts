import { z } from "zod";
import { EMBEDDING, SUPPORTED_FORMAT_VERSION } from "../config";
import { MASK_TOKENS, type Content, type DataFile, type EmbeddingInfo, type Loc } from "./types";
import { getUnitText, unitKey } from "./units";

export type DataFileErrorCode =
  | "not-json-object"
  | "not-gian-data"
  | "newer-version"
  | "invalid-shape"
  | "span-out-of-range"
  | "span-mismatch"
  | "span-overlap"
  | "mask-mismatch"
  | "duplicate-id"
  | "unknown-type"
  | "bad-vector";
export interface DataFileError {
  code: DataFileErrorCode;
  path: string;
  message: string;
}
export type ParseResult = { ok: true; data: DataFile } | { ok: false; errors: DataFileError[] };

const cellSchema = z.object({
  text: z.string(),
  colSpan: z.number().int().positive().optional(),
  rowSpan: z.number().int().positive().optional(),
  header: z.boolean().optional(),
});
const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("p"), text: z.string() }),
  z.object({ type: z.literal("table"), rows: z.array(z.array(cellSchema)) }),
]);
const range = { start: z.number().int().nonnegative(), end: z.number().int().nonnegative() };
const locSchema = z.union([
  z.object({ in: z.literal("title"), ...range }),
  z.object({
    in: z.literal("body"),
    block: z.number().int().nonnegative(),
    cell: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]).optional(),
    ...range,
  }),
]);
const fieldSchema = z.object({
  key: z.string(),
  kind: z.enum(["schoolYear", "subject", "datetime", "amount", "count", "text"]),
  label: z.string(),
  fill: z.enum(["auto", "input"]),
  original: z.string(),
  spans: z.array(locSchema),
});
const maskSchema = z.union([
  z.object({
    in: z.literal("title"),
    ...range,
    category: z.enum(["name", "phone", "account", "email", "rrn", "address"]),
  }),
  z.object({
    in: z.literal("body"),
    block: z.number().int().nonnegative(),
    cell: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]).optional(),
    ...range,
    category: z.enum(["name", "phone", "account", "email", "rrn", "address"]),
  }),
]);
const dataFileSchema = z.object({
  format: z.literal("gian-data"),
  formatVersion: z.number().int(),
  dataVersion: z.string(),
  school: z.string(),
  createdAt: z.string(),
  embedding: z.object({
    model: z.string(),
    dtype: z.string(),
    dim: z.number().int().positive(),
    encoding: z.literal("base64-float32le"),
    textRule: z.string(),
  }),
  docTypes: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      template: z.object({
        title: z.string(),
        body: z.array(blockSchema),
        fields: z.array(fieldSchema),
      }),
    }),
  ),
  documents: z.array(
    z.object({
      id: z.string(),
      docNumber: z.string().optional(),
      schoolYear: z.number().int(),
      producedOn: z.string().optional(),
      department: z.string().optional(),
      typeId: z.string(),
      title: z.string(),
      body: z.array(blockSchema).nullable(),
      fields: z.array(fieldSchema),
      masks: z.array(maskSchema).optional(),
      vector: z.string(),
    }),
  ),
});

function err(code: DataFileErrorCode, path: string, message: string): DataFileError {
  return { code, path, message };
}

function unitLabel(loc: Loc): string {
  if (loc.in === "title") return "제목";
  const block = `본문 ${loc.block + 1}번째 항목`;
  return loc.cell ? `${block}의 표 ${loc.cell[0] + 1}줄 ${loc.cell[1] + 1}칸` : block;
}

/** 위치 범위, original 일치, 겹침, 가림 표지 일치를 검사한다. */
export function validateContent(content: Content, path: string): DataFileError[] {
  const errors: DataFileError[] = [];
  const spansByUnit = new Map<string, { start: number; end: number }[]>();
  const doc = `「${content.title}」`;

  // 위치가 실제 글자 단위 안에 있는지 확인하고, 있으면 그 글자 단위의 글자를 돌려준다.
  const textAt = (loc: Loc, at: string): string | null => {
    let text: string;
    try {
      text = getUnitText(content, loc);
    } catch {
      errors.push(
        err(
          "span-out-of-range",
          at,
          `${doc}의 ${unitLabel(loc)}에서 강조 위치를 찾을 수 없습니다.`,
        ),
      );
      return null;
    }
    if (loc.start >= loc.end || loc.end > text.length) {
      errors.push(
        err(
          "span-out-of-range",
          at,
          `${doc}의 ${unitLabel(loc)}에서 위치(${loc.start}~${loc.end})가 글자 길이(${text.length})를 벗어났습니다.`,
        ),
      );
      return null;
    }
    return text;
  };

  content.fields.forEach((field, f) => {
    field.spans.forEach((span, s) => {
      const at = `${path}.fields[${f}].spans[${s}]`;
      const text = textAt(span, at);
      if (text === null) return;
      if (text.slice(span.start, span.end) !== field.original) {
        errors.push(
          err(
            "span-mismatch",
            at,
            `${doc}의 ${unitLabel(span)}에서 "${field.label}" 항목의 글자가 원래 값("${field.original}")과 다릅니다.`,
          ),
        );
      }
      const key = unitKey(span);
      const list = spansByUnit.get(key) ?? [];
      const clash = list.find((o) => span.start < o.end && o.start < span.end);
      if (clash)
        errors.push(
          err(
            "span-overlap",
            at,
            `${doc}의 ${unitLabel(span)}에서 "${field.label}" 항목의 위치가 다른 항목과 겹칩니다.`,
          ),
        );
      list.push({ start: span.start, end: span.end });
      spansByUnit.set(key, list);
    });
  });

  (content.masks ?? []).forEach((mask, m) => {
    const at = `${path}.masks[${m}]`;
    const text = textAt(mask, at);
    if (text === null) return;
    if (text.slice(mask.start, mask.end) !== MASK_TOKENS[mask.category]) {
      errors.push(
        err(
          "mask-mismatch",
          at,
          `${doc}의 ${unitLabel(mask)}에서 가림 위치의 글자가 "${MASK_TOKENS[mask.category]}"와 다릅니다.`,
        ),
      );
    }
  });

  return errors;
}

export function encodeVector(v: Float32Array): string {
  const bytes = new Uint8Array(v.length * 4);
  const view = new DataView(bytes.buffer);
  v.forEach((x, i) => view.setFloat32(i * 4, x, true));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decodeVector(b64: string, dim: number): Float32Array {
  const bin = atob(b64);
  if (bin.length !== dim * 4)
    throw new RangeError(`벡터 길이가 맞지 않습니다: ${bin.length / 4} (기대: ${dim})`);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const out = new Float32Array(dim);
  for (let i = 0; i < dim; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

export function embeddingMatches(info: EmbeddingInfo): boolean {
  return (
    info.model === EMBEDDING.model &&
    info.dtype === EMBEDDING.dtype &&
    info.dim === EMBEDDING.dim &&
    info.textRule === EMBEDDING.textRule
  );
}

export function formatDataVersion(v: string): string {
  const m = /^(\d{4})-(\d{1,2})$/.exec(v);
  return m ? `${m[1]}년 ${Number(m[2])}월 버전` : v;
}

export function parseDataFile(json: unknown): ParseResult {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return {
      ok: false,
      errors: [err("not-json-object", "", "데이터 파일이 JSON 객체가 아닙니다.")],
    };
  }
  const obj = json as Record<string, unknown>;
  if (obj.format !== "gian-data") {
    return {
      ok: false,
      errors: [err("not-gian-data", "format", "기안 작성 도우미의 데이터 파일이 아닙니다.")],
    };
  }
  if (typeof obj.formatVersion === "number" && obj.formatVersion > SUPPORTED_FORMAT_VERSION) {
    return {
      ok: false,
      errors: [
        err(
          "newer-version",
          "formatVersion",
          "더 새로운 형식의 데이터 파일입니다. 웹페이지를 새로 고친 뒤 다시 시도해 주세요.",
        ),
      ],
    };
  }
  const shape = dataFileSchema.safeParse(obj);
  if (!shape.success) {
    return {
      ok: false,
      errors: shape.error.issues.map((i) => {
        const path = i.path
          .map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`))
          .join("")
          .replace(/^\./, "");
        return err(
          "invalid-shape",
          path,
          "데이터 파일의 형식이 올바르지 않습니다. 변환·검수 화면에서 만든 파일이 맞는지 확인해 주세요.",
        );
      }),
    };
  }
  const data = shape.data as DataFile;
  const errors: DataFileError[] = [];

  const typeIds = new Set<string>();
  data.docTypes.forEach((t, i) => {
    typeIds.add(t.id);
    errors.push(...validateContent({ ...t.template }, `docTypes[${i}].template`));
  });

  const seen = new Set<string>();
  data.documents.forEach((d, i) => {
    const at = `documents[${i}]`;
    if (seen.has(d.id))
      errors.push(
        err(
          "duplicate-id",
          `${at}.id`,
          `같은 문서 번호("${d.id}")를 가진 기안이 둘 이상 있습니다.`,
        ),
      );
    seen.add(d.id);
    if (!typeIds.has(d.typeId))
      errors.push(
        err(
          "unknown-type",
          `${at}.typeId`,
          `「${d.title}」의 기안 유형("${d.typeId}")이 데이터 파일에 없습니다.`,
        ),
      );
    try {
      decodeVector(d.vector, data.embedding.dim);
    } catch {
      errors.push(
        err(
          "bad-vector",
          `${at}.vector`,
          `「${d.title}」의 검색용 벡터가 올바르지 않거나 길이가 ${data.embedding.dim}와 다릅니다.`,
        ),
      );
    }
    errors.push(...validateContent(d, at));
  });

  return errors.length ? { ok: false, errors } : { ok: true, data };
}

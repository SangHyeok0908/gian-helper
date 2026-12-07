import type { Block, UnitRef } from "./types";

type UnitContent = { title: string; body: Block[] | null };

export function listUnits(content: UnitContent): UnitRef[] {
  const refs: UnitRef[] = [{ in: "title" }];
  (content.body ?? []).forEach((block, b) => {
    if (block.type === "p") {
      refs.push({ in: "body", block: b });
    } else {
      block.rows.forEach((row, r) =>
        row.forEach((_, c) => refs.push({ in: "body", block: b, cell: [r, c] })),
      );
    }
  });
  return refs;
}

export function unitKey(ref: UnitRef): string {
  if (ref.in === "title") return "title";
  return ref.cell ? `b${ref.block}:${ref.cell[0]}:${ref.cell[1]}` : `b${ref.block}`;
}

function missing(ref: UnitRef): RangeError {
  return new RangeError(`글자 단위를 찾을 수 없습니다: ${unitKey(ref)}`);
}

export function getUnitText(content: UnitContent, ref: UnitRef): string {
  if (ref.in === "title") return content.title;
  const block = content.body?.[ref.block];
  if (!block) throw missing(ref);
  if (block.type === "p") {
    if (ref.cell) throw missing(ref);
    return block.text;
  }
  if (!ref.cell) throw missing(ref);
  const cell = block.rows[ref.cell[0]]?.[ref.cell[1]];
  if (!cell) throw missing(ref);
  return cell.text;
}

export function setUnitText<T extends UnitContent>(content: T, ref: UnitRef, text: string): T {
  getUnitText(content, ref); // 없는 위치면 RangeError
  if (ref.in === "title") return { ...content, title: text };
  const body = (content.body as Block[]).map((block, b): Block => {
    if (b !== ref.block) return block;
    if (block.type === "p") return { ...block, text };
    const [r, c] = ref.cell as [number, number];
    return {
      ...block,
      rows: block.rows.map((row, i) =>
        i !== r ? row : row.map((cell, j) => (j !== c ? cell : { ...cell, text })),
      ),
    };
  });
  return { ...content, body };
}

export function parseUnitKey(key: string): UnitRef {
  if (key === "title") return { in: "title" };
  const m = /^b(\d+)(?::(\d+):(\d+))?$/.exec(key);
  if (!m) throw new RangeError(`글자 단위 키 형식이 올바르지 않습니다: ${key}`);
  const block = Number(m[1]);
  return m[2] === undefined
    ? { in: "body", block }
    : { in: "body", block, cell: [Number(m[2]), Number(m[3])] };
}

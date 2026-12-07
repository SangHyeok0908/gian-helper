import type { Block } from "../core/types";
import { docNumberFromFileName, odtToContent } from "./odt";

export type BodyReadResult =
  { ok: true; body: Block[]; docNumber: string | null } | { ok: false; message: string };

const MESSAGES = {
  unsupported:
    "지원하지 않는 파일 형식입니다. K-에듀파인의 'PC에 저장'으로 받은 본문 파일(.odt)을 선택해 주세요.",
  unreadable: "본문 파일(.odt)을 읽을 수 없습니다. 파일이 손상되지 않았는지 확인해 주세요.",
  noBody:
    "이 파일에서 본문 영역을 찾지 못했습니다. K-에듀파인의 'PC에 저장'으로 받은 본문 파일인지 확인해 주세요.",
  empty: "파일에서 본문을 찾지 못했습니다.",
};

export const isBodyFileName = (name: string): boolean => /\.odt$/i.test(name);

export async function readBodyFile(file: File): Promise<BodyReadResult> {
  if (!isBodyFileName(file.name)) return { ok: false, message: MESSAGES.unsupported };
  try {
    const { body, docNumber } = odtToContent(new Uint8Array(await file.arrayBuffer()));
    if (body.length === 0) return { ok: false, message: MESSAGES.empty };
    return { ok: true, body, docNumber: docNumber ?? docNumberFromFileName(file.name) };
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error && e.message === "odt-no-body" ? MESSAGES.noBody : MESSAGES.unreadable,
    };
  }
}

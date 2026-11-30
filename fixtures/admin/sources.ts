import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCES_DIR = join(dirname(fileURLToPath(import.meta.url)), "sources");

/** 「PC에 저장」 이름 `(문서번호 (본문)) 제목.odt`인 가상 원문 파일의 절대 경로. */
export function sourcePath(docNumber: string): string {
  const prefix = `(${docNumber} (본문)) `;
  const name = readdirSync(SOURCES_DIR).find((n) => n.startsWith(prefix));
  if (!name) throw new Error(`no source file for ${docNumber} in ${SOURCES_DIR}`);
  return join(SOURCES_DIR, name);
}

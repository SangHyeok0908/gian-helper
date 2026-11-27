// @huggingface/transformers가 의존하는 onnxruntime-web의 wasm/mjs 파일을 public/ort/로 복사한다.
// 실행 환경에 따라 런타임이 고르는 ort-wasm-simd-threaded* 변형만 복사한다(ort.*.mjs 묶음은 쓰지 않는다).
// transformers의 package.json 기준으로 찾으므로 고정된 버전과 항상 같은 파일이 복사된다.
import { createRequire } from "node:module";
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const requireFromRoot = createRequire(join(root, "package.json"));
// transformers의 package.json은 exports에 노출되지 않으므로, 진입점 경로에서 패키지 폴더를 찾는다.
const transformersEntry = requireFromRoot.resolve("@huggingface/transformers");
const requireFromTransformers = createRequire(transformersEntry);
const ortEntry = requireFromTransformers.resolve("onnxruntime-web");
const ortDist = dirname(ortEntry);

const out = join(root, "public", "ort");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const files = readdirSync(ortDist).filter((f) => /^ort-wasm-simd-threaded.*\.(mjs|wasm)$/.test(f));
for (const f of files) cpSync(join(ortDist, f), join(out, f));
console.log(`copy-ort: ${files.length} files -> public/ort`);

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { assembleDataFile, documents } from "../fixtures/authoring/index";
import { encodeVector, parseDataFile } from "../src/core/dataFile";
import { passageText } from "../src/core/search/docText";
import { createEmbedder } from "../src/ml/embedderCore";

const OUT = "fixtures/dist/gian-sample-2026-11.json";
const BATCH = 8;

const embedder = await createEmbedder();
const texts = documents.map(passageText);
const vectors: string[] = [];
for (let i = 0; i < texts.length; i += BATCH) {
  for (const v of await embedder.embed(texts.slice(i, i + BATCH))) vectors.push(encodeVector(v));
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(assembleDataFile(vectors), null, 1) + "\n");

const result = parseDataFile(JSON.parse(readFileSync(OUT, "utf8")));
if (!result.ok) {
  console.error(result.errors.map((e) => `${e.path}: ${e.message}`).join("\n"));
  process.exit(1);
}
console.log(`${result.data.documents.length} documents written`);

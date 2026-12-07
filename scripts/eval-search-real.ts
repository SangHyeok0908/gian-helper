import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateQueries, formatReport, type EvalQuery } from "../fixtures/lib/searchEval";
import { flattenBody, passageText, queryText } from "../src/core/search/docText";
import type { IndexedDoc } from "../src/core/search/rank";
import { createEmbedder } from "../src/ml/embedderCore";

// 실제 기안으로 검색 적중률을 잰다. 실제 기안과 요청 파일은 저장소에 넣지 않는다.
// 기본 출력에는 집계 수치만 적고, 요청 문장과 문서번호는 --misses를 준 경우에만 적는다.
interface StoredQuery {
  id: string;
  query: string;
  relevant: string[];
  excluded?: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "K-에듀파인_데이터");
const evalDir = join(dataDir, "측정");
const queryPath = join(evalDir, "queries.json");
const GUIDE = [
  "실제 기안 측정에 필요한 파일이 없습니다.",
  `  문서등록대장 CSV와 본문 파일(.odt): ${dataDir}`,
  `  요청 파일: ${queryPath}`,
  '  요청 파일의 형식: [{ "id": "r-001", "query": "요청 문장", "relevant": ["문서번호"], "excluded": "제외한 이유(선택)" }]',
  "  --titles를 주면 정답 표기에 쓸 문서번호와 제목의 목록을 측정 폴더에 저장합니다.",
].join("\n");

if (!existsSync(dataDir)) {
  console.log(GUIDE);
  process.exit(0);
}

// odtToContent는 DOMParser를 쓴다(scripts/inspect-odt.ts와 같은 준비).
const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
  JSDOM: new (html: string) => { window: { DOMParser: typeof DOMParser } };
};
globalThis.DOMParser = new JSDOM("").window.DOMParser;
const { buildRealCorpus, bodyTag } = await import("../fixtures/lib/realCorpus");

const names = readdirSync(dataDir).map((n) => n.normalize("NFC"));
const read = (name: string) => {
  const actual = readdirSync(dataDir).find((n) => n.normalize("NFC") === name)!;
  return new Uint8Array(readFileSync(join(dataDir, actual)));
};
const { docs, skipped } = buildRealCorpus({
  registers: names
    .filter((n) => /\.csv$/i.test(n))
    .sort()
    .map(read),
  bodies: names
    .filter((n) => /\.odt$/i.test(n))
    .map((fileName) => ({ fileName, bytes: read(fileName) })),
});
const withBody = docs.filter((d) => d.body !== null).length;
console.log(`문서 ${docs.length}건(본문 있음 ${withBody}, 제목만 ${docs.length - withBody})`);
console.log(
  `색인에 넣지 않은 건수: 결재취소 ${skipped.cancelled}, 문서번호 중복 ${skipped.duplicate}, 읽을 수 없는 행 ${skipped.invalidRow}, 색인에 없는 문서의 본문 ${skipped.bodyWithoutRow} / 읽지 못한 본문 ${skipped.unreadableBody}`,
);

if (process.argv.includes("--titles")) {
  mkdirSync(evalDir, { recursive: true });
  const out = join(evalDir, "titles.tsv");
  writeFileSync(
    out,
    docs.map((d) => `${d.id}\t${d.body ? "본문" : "제목만"}\t${d.title}`).join("\n") + "\n",
  );
  console.log(`문서번호와 제목의 목록을 저장했습니다: ${out}`);
  process.exit(0);
}
if (!existsSync(queryPath)) {
  console.log(GUIDE);
  process.exit(0);
}

const stored: StoredQuery[] = JSON.parse(readFileSync(queryPath, "utf8"));
const used = stored.filter((q) => q.excluded === undefined);
const queries: EvalQuery[] = used.map((q) => ({
  id: q.id,
  query: q.query,
  relevant: q.relevant,
  tag: q.relevant.length > 0 ? bodyTag(q.relevant, docs) : undefined,
}));

const embedder = await createEmbedder();
const embedAll = async (texts: string[]): Promise<Float32Array[]> => {
  const out: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += 8)
    out.push(...(await embedder.embed(texts.slice(i, i + 8))));
  return out;
};
const docVectors = await embedAll(docs.map(passageText));
const queryVectors = await embedAll(queries.map((q) => queryText(q.query)));
// buildIndex와 같은 식으로 색인의 글을 만든다.
const text = (d: (typeof docs)[number]) => `${d.title}\n${flattenBody(d.body)}`;
const semanticIndex: IndexedDoc[] = docs.map((d, i) => ({
  id: d.id,
  text: text(d),
  vector: docVectors[i],
}));
const keywordIndex: IndexedDoc[] = docs.map((d) => ({ id: d.id, text: text(d), vector: null }));

const results = evaluateQueries({ queries, queryVectors, semanticIndex, keywordIndex });
const answerable = queries.filter((q) => q.relevant.length > 0).length;
console.log(
  `요청 ${queries.length}건(정답 있음 ${answerable}, 정답 없음 ${queries.length - answerable}), 제외 ${stored.length - used.length}건`,
);
console.log(formatReport(results, ["body", "title-only", "mixed"]));

if (process.argv.includes("--misses")) {
  const byId = new Map(queries.map((q) => [q.id, q]));
  for (const mode of ["semantic", "keyword"] as const) {
    console.log(`\n[${mode}] 순위만으로 보아도 상위 3건에 정답이 없는 요청`);
    for (const r of results.filter((x) => x.answerable && !x[mode].rankHit))
      console.log(
        `  ${r.id} (${r.tag}) "${byId.get(r.id)!.query}" 정답: ${byId.get(r.id)!.relevant.join(", ")}`,
      );
  }
}

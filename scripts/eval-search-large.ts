import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateQueries,
  formatReport,
  wordingOf,
  type EvalQuery,
  type QueryResult,
} from "../fixtures/lib/searchEval";
import { groups } from "../fixtures/searchEval/documents";
import { parseDataFile } from "../src/core/dataFile";
import { queryText } from "../src/core/search/docText";
import { buildIndex } from "../src/core/search/rank";
import { createEmbedder } from "../src/ml/embedderCore";

interface StoredQuery {
  id: string;
  query: string;
  groups: string[];
  excluded?: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const parsed = parseDataFile(
  JSON.parse(readFileSync(join(root, "fixtures/dist/gian-search-eval-2026-12.json"), "utf8")),
);
if (!parsed.ok)
  throw new Error(`데이터 파일 오류: ${parsed.errors.map((e) => e.message).join("; ")}`);
const documents = parsed.data.documents;
const stored: StoredQuery[] = JSON.parse(
  readFileSync(join(root, "fixtures/searchEval/queries.json"), "utf8"),
);

const groupByKey = new Map(groups.map((g) => [g.key, g]));
const used = stored.filter((q) => q.excluded === undefined);
const queries: EvalQuery[] = used.map((q) => {
  const matched = q.groups.map((key) => {
    const g = groupByKey.get(key);
    if (!g) throw new Error(`요청 ${q.id}: 없는 묶음 ${key}`);
    return g;
  });
  return {
    id: q.id,
    query: q.query,
    relevant: matched.flatMap((g) => g.docIds),
    tag:
      matched.length > 0
        ? wordingOf(
            q.query,
            matched.map((g) => g.subject),
          )
        : undefined,
  };
});

const embedder = await createEmbedder();
const queryVectors = await embedder.embed(queries.map((q) => queryText(q.query)));
const results = evaluateQueries({
  queries,
  queryVectors,
  semanticIndex: buildIndex(documents, true),
  keywordIndex: buildIndex(documents, false),
});

const answerable = queries.filter((q) => q.relevant.length > 0).length;
console.log(
  `문서 ${documents.length}건, 요청 ${queries.length}건(정답 있음 ${answerable}, 정답 없음 ${queries.length - answerable}), 제외 ${stored.length - used.length}건`,
);
console.log(formatReport(results, ["same", "paraphrase"]));

if (process.argv.includes("--misses")) {
  const byId = new Map(queries.map((q) => [q.id, q]));
  const missed = (mode: "semantic" | "keyword") =>
    results.filter((r: QueryResult) => r.answerable && !r[mode].rankHit);
  for (const mode of ["semantic", "keyword"] as const) {
    console.log(`\n[${mode}] 순위만으로 보아도 상위 3건에 정답이 없는 요청`);
    for (const r of missed(mode)) console.log(`  ${r.id} (${r.tag}) "${byId.get(r.id)!.query}"`);
  }
}

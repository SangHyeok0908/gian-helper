import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SEARCH } from "../src/config";
import { parseDataFile } from "../src/core/dataFile";
import { queryText } from "../src/core/search/docText";
import { keywordScore } from "../src/core/search/keyword";
import { buildIndex, rankDocuments, type IndexedDoc } from "../src/core/search/rank";
import { cosine } from "../src/core/search/vector";
import { createEmbedder } from "../src/ml/embedderCore";

interface TestQuery {
  query: string;
  relevant: string[];
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const parsed = parseDataFile(
  JSON.parse(readFileSync(join(root, "fixtures/dist/gian-sample-2026-11.json"), "utf8")),
);
if (!parsed.ok)
  throw new Error(`데이터 파일 오류: ${parsed.errors.map((e) => e.message).join("; ")}`);
const documents = parsed.data.documents;
const queries: TestQuery[] = JSON.parse(readFileSync(join(root, "fixtures/queries.json"), "utf8"));

const embedder = await createEmbedder();
const queryVectors = await embedder.embed(queries.map((q) => queryText(q.query)));

const semanticIndex = buildIndex(documents, true);
const keywordIndex = buildIndex(documents, false);

type Mode = "semantic" | "keyword";

// 기준값 보정용: 임계값을 적용하기 전의 1위 점수(rankDocuments와 같은 식)
function topScore(mode: Mode, query: string, vector: Float32Array, index: IndexedDoc[]): number {
  let best = -Infinity;
  for (const d of index) {
    const kw = keywordScore(query, d.text);
    const score =
      mode === "semantic"
        ? SEARCH.semanticWeight * cosine(vector, d.vector as Float32Array) +
          SEARCH.keywordWeight * kw
        : kw;
    if (score > best) best = score;
  }
  return best;
}

const pct = (n: number, d: number) => `${((n / d) * 100).toFixed(1)}%`;
const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return `min ${s[0].toFixed(3)}  median ${mid.toFixed(3)}  max ${s[s.length - 1].toFixed(3)}`;
};

const lines: string[] = [];
const dist: string[] = [];
for (const mode of ["semantic", "keyword"] as const) {
  const index = mode === "semantic" ? semanticIndex : keywordIndex;
  let hits = 0,
    answerable = 0,
    noMatchOk = 0,
    unanswerable = 0;
  const misses: string[] = [];
  const answerableTop: number[] = [];
  const unanswerableTop: number[] = [];
  queries.forEach((q, i) => {
    const vector = queryVectors[i];
    const outcome = rankDocuments({
      query: q.query,
      queryVector: mode === "semantic" ? vector : null,
      index,
    });
    const top = topScore(mode, q.query, vector, index);
    if (q.relevant.length > 0) {
      answerable++;
      answerableTop.push(top);
      const top3 = outcome.hits.slice(0, 3).map((h) => h.docId);
      if (q.relevant.some((id) => top3.includes(id))) hits++;
      else
        misses.push(
          `  [${mode}] "${q.query}" -> 상위 3건: ${top3.join(", ") || "(없음)"}  (정답: ${q.relevant.join(", ")})`,
        );
    } else {
      unanswerable++;
      unanswerableTop.push(top);
      if (outcome.noMatch) noMatchOk++;
      else
        misses.push(
          `  [${mode}] "${q.query}" (정답 없음) -> 상위 3건: ${outcome.hits
            .slice(0, 3)
            .map((h) => h.docId)
            .join(", ")}`,
        );
    }
  });
  lines.push(
    `${mode.padEnd(9)} hit@3: ${hits}/${answerable} (${pct(hits, answerable)})   no-match: ${noMatchOk}/${unanswerable}`,
  );
  if (misses.length > 0) lines.push(...misses);
  const th = SEARCH.thresholds[mode];
  dist.push(`[${mode}] 기준값 high ${th.high} / medium ${th.medium}`);
  dist.push(`  정답 있는 요청의 1위 점수:   ${stats(answerableTop)}`);
  dist.push(`  정답 없는 요청의 1위 점수:   ${stats(unanswerableTop)}`);
}
console.log(lines.join("\n"));
console.log("\n점수 분포");
console.log(dist.join("\n"));

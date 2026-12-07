// 임베딩 모델 후보를 같은 가상 데이터로 비교한다. 결과 해설은 docs/임베딩-모델-비교-측정.md에 있다.
// 실행: npm run eval:embeddings [-- <후보 key> ...]   (key를 생략하면 모든 후보를 측정)
// 모델 파일 저장 위치를 바꾸려면 EMBED_CACHE_DIR 환경 변수를 지정한다. 모든 후보를 처음 내려받으면 약 3GB이다.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AutoModel, AutoTokenizer, env, pipeline } from "@huggingface/transformers";
import { documents } from "../fixtures/authoring/index";
import { SEARCH } from "../src/config";
import { flattenBody } from "../src/core/search/docText";
import { keywordScore } from "../src/core/search/keyword";
import type { GianDocument } from "../src/core/types";

interface TestQuery {
  query: string;
  relevant: string[];
}
type Pooling = "mean" | "cls" | "sentence_embedding";
interface Candidate {
  key: string;
  repo: string;
  dtype: "q8" | "q4" | "fp32";
  pooling: Pooling;
  queryText: (q: string) => string;
  docText: (d: GianDocument) => string;
  modelFileName?: string;
  sizeMB: number;
  note?: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const queries: TestQuery[] = JSON.parse(readFileSync(join(root, "fixtures/queries.json"), "utf8"));
env.allowLocalModels = false;
if (process.env.EMBED_CACHE_DIR) env.cacheDir = process.env.EMBED_CACHE_DIR;

// 문서 입력은 textRule v1(src/core/search/docText.ts)과 같게 제목과 본문 앞 500자로 만들고, 접두어만 모델의 안내를 따른다.
const plain = (d: GianDocument) => `${d.title}\n${flattenBody(d.body).slice(0, SEARCH.bodyChars)}`;
const e5Query = (q: string) => `query: ${q.trim()}`;
const e5Doc = (d: GianDocument) => `passage: ${plain(d)}`;
const noPrefix = (q: string) => q.trim();
const gemmaQuery = (q: string) => `task: search result | query: ${q.trim()}`;
const gemmaDoc = (d: GianDocument) =>
  `title: ${d.title} | text: ${flattenBody(d.body).slice(0, SEARCH.bodyChars)}`;

// sizeMB: 브라우저가 내려받는 ONNX 파일의 용량(2026-11-29 Hugging Face에서 확인)
const CANDIDATES: Candidate[] = [
  {
    key: "e5-small",
    repo: "Xenova/multilingual-e5-small",
    dtype: "q8",
    pooling: "mean",
    queryText: e5Query,
    docText: e5Doc,
    sizeMB: 118,
    note: "현재 사용 중",
  },
  {
    key: "ko-sroberta",
    repo: "jhgan/ko-sroberta-multitask",
    dtype: "fp32",
    modelFileName: "model_qint8_avx512_vnni",
    pooling: "mean",
    queryText: noPrefix,
    docText: plain,
    sizeMB: 111,
    note: "한국어 전용",
  },
  {
    key: "minilm-l12",
    repo: "Xenova/paraphrase-multilingual-MiniLM-L12-v2",
    dtype: "q8",
    pooling: "mean",
    queryText: noPrefix,
    docText: plain,
    sizeMB: 118,
  },
  {
    key: "embeddinggemma-q4",
    repo: "onnx-community/embeddinggemma-300m-ONNX",
    dtype: "q4",
    pooling: "sentence_embedding",
    queryText: gemmaQuery,
    docText: gemmaDoc,
    sizeMB: 197,
  },
  {
    key: "e5-base",
    repo: "Xenova/multilingual-e5-base",
    dtype: "q8",
    pooling: "mean",
    queryText: e5Query,
    docText: e5Doc,
    sizeMB: 279,
  },
  {
    key: "mpnet-base",
    repo: "Xenova/paraphrase-multilingual-mpnet-base-v2",
    dtype: "q8",
    pooling: "mean",
    queryText: noPrefix,
    docText: plain,
    sizeMB: 279,
  },
  {
    key: "embeddinggemma-q8",
    repo: "onnx-community/embeddinggemma-300m-ONNX",
    dtype: "q8",
    pooling: "sentence_embedding",
    queryText: gemmaQuery,
    docText: gemmaDoc,
    sizeMB: 309,
  },
  {
    key: "arctic-m-v2",
    repo: "Snowflake/snowflake-arctic-embed-m-v2.0",
    dtype: "q8",
    pooling: "cls",
    queryText: e5Query,
    docText: plain,
    sizeMB: 311,
  },
  {
    key: "e5-large",
    repo: "Xenova/multilingual-e5-large",
    dtype: "q8",
    pooling: "mean",
    queryText: e5Query,
    docText: e5Doc,
    sizeMB: 562,
  },
  {
    key: "bge-m3",
    repo: "Xenova/bge-m3",
    dtype: "q8",
    pooling: "cls",
    queryText: noPrefix,
    docText: plain,
    sizeMB: 570,
  },
];

type Embed = (texts: string[]) => Promise<Float32Array[]>;

function unit(v: Float32Array): Float32Array {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  return v.map((x) => x / n);
}

async function loadEmbedder(c: Candidate): Promise<Embed> {
  const opts = { dtype: c.dtype, ...(c.modelFileName ? { model_file_name: c.modelFileName } : {}) };
  if (c.pooling === "sentence_embedding") {
    // EmbeddingGemma는 풀링과 투영까지 끝난 sentence_embedding을 직접 내보낸다.
    const tokenizer = await AutoTokenizer.from_pretrained(c.repo);
    const model = await AutoModel.from_pretrained(c.repo, opts);
    return async (texts) => {
      const out: Float32Array[] = [];
      for (const t of texts) {
        const { sentence_embedding } = await model(
          tokenizer([t], { padding: true, truncation: true }),
        );
        out.push(unit(Float32Array.from(sentence_embedding.data as Float32Array)));
      }
      return out;
    };
  }
  const extractor = await pipeline("feature-extraction", c.repo, opts);
  return async (texts) => {
    const out: Float32Array[] = [];
    for (const t of texts) {
      // 한 건씩 넣어서 패딩이 결과에 끼치는 영향을 없앤다
      const r = await extractor([t], { pooling: c.pooling as "mean" | "cls", normalize: true });
      out.push(Float32Array.from(r.data as Float32Array));
    }
    return out;
  };
}

function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

// 요청 1건의 판정 재료: 정답 문서의 가장 높은 순위와, 기준값과 비교할 1위 점수
interface Outcome {
  query: string;
  answerable: boolean;
  rank: number;
  top: number;
}

function rankAll(
  docVecs: Float32Array[],
  queryVecs: Float32Array[],
  cosineWeight: number,
  keywordWeight: number,
): Outcome[] {
  return queries.map((q, i) => {
    const scored = documents
      .map((d, j) => ({
        id: d.id,
        s:
          cosineWeight * dot(queryVecs[i], docVecs[j]) +
          keywordWeight * keywordScore(q.query, `${d.title}\n${flattenBody(d.body)}`),
      }))
      .sort((a, b) => b.s - a.s);
    const rank = q.relevant.length
      ? Math.min(...q.relevant.map((id) => scored.findIndex((x) => x.id === id) + 1))
      : 0;
    return { query: q.query, answerable: q.relevant.length > 0, rank, top: scored[0].s };
  });
}

// 기준값 t에서 화면이 올바르게 동작하는가: 정답이 있으면 1위 점수가 t 이상이고 정답이 3위 안, 정답이 없으면 1위 점수가 t 미만
const correctAt = (o: Outcome, t: number) => (o.answerable ? o.top >= t && o.rank <= 3 : o.top < t);

function bestThreshold(outcomes: Outcome[]): { t: number; correct: number } {
  const tops = [...new Set(outcomes.map((o) => o.top))].sort((a, b) => a - b);
  const points = [
    tops[0] - 1e-6,
    ...tops.map((v, i) => (i + 1 < tops.length ? (v + tops[i + 1]) / 2 : v + 1e-6)),
  ];
  let best = { t: 0, correct: -1 };
  for (const t of points) {
    const correct = outcomes.filter((o) => correctAt(o, t)).length;
    if (correct > best.correct) best = { t, correct };
  }
  return best;
}

const selected = process.argv.slice(2);
const unknown = selected.filter((k) => !CANDIDATES.some((c) => c.key === k));
if (unknown.length)
  throw new Error(
    `알 수 없는 후보: ${unknown.join(", ")} (가능한 값: ${CANDIDATES.map((c) => c.key).join(", ")})`,
  );

const answerableCount = queries.filter((q) => q.relevant.length > 0).length;
const table = [
  "| 모델 | 용량(MB) | 차원 | hit@1 | hit@3 | MRR | 최적 기준값 정답 | LOO 정답 | 요청 1건(ms) |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
];
const notes: string[] = [];
for (const c of CANDIDATES.filter((c) => selected.length === 0 || selected.includes(c.key))) {
  console.error(`측정 중: ${c.key} (${c.repo})`);
  const embed = await loadEmbedder(c);
  const docVecs = await embed(documents.map(c.docText));
  const t0 = performance.now();
  const queryVecs = await embed(queries.map((q) => c.queryText(q.query)));
  const perQueryMs = (performance.now() - t0) / queries.length;

  const outcomes = rankAll(docVecs, queryVecs, SEARCH.semanticWeight, SEARCH.keywordWeight);
  const answerable = outcomes.filter((o) => o.answerable);
  const hit1 = answerable.filter((o) => o.rank === 1).length;
  const hit3 = answerable.filter((o) => o.rank <= 3).length;
  const mrr = answerable.reduce((s, o) => s + 1 / o.rank, 0) / answerable.length;
  const best = bestThreshold(outcomes);
  // LOO(하나 빼고 보정): 나머지 요청으로 기준값을 정한 뒤, 뺀 요청 1건을 그 기준값으로 판정한다
  const loo = outcomes.filter((o, i) =>
    correctAt(o, bestThreshold(outcomes.filter((_, j) => j !== i)).t),
  ).length;

  const name = `${c.key}${c.note ? ` (${c.note})` : ""}`;
  table.push(
    `| ${name} | ${c.sizeMB} | ${docVecs[0].length} | ${hit1}/${answerableCount} | ${hit3}/${answerableCount} | ${mrr.toFixed(3)} | ${best.correct}/${queries.length} | ${loo}/${queries.length} | ${perQueryMs.toFixed(0)} |`,
  );
  notes.push(`\n[${c.key}] 최적 기준값 ${best.t.toFixed(3)}`);
  if (c.key === "e5-small") {
    const current = SEARCH.thresholds.semantic.medium;
    notes.push(
      `  현재 기준값 ${current} 적용 시 정답 ${outcomes.filter((o) => correctAt(o, current)).length}/${queries.length}`,
    );
  }
  for (const o of answerable)
    if (o.rank > 3) notes.push(`  정답이 3위 밖: "${o.query}" (정답 순위 ${o.rank})`);
  for (const o of outcomes) {
    if (correctAt(o, best.t) || (o.answerable && o.rank > 3)) continue;
    notes.push(
      `  최적 기준값에서 틀림: "${o.query}" (${o.answerable ? "정답이 있는데 점수 미달" : "정답이 없는데 결과 표시"}, 1위 점수 ${o.top.toFixed(3)})`,
    );
  }
}
console.log(table.join("\n"));
console.log(notes.join("\n"));

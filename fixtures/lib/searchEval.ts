import { SEARCH } from "../../src/config";
import { keywordScore } from "../../src/core/search/keyword";
import { rankDocuments, type IndexedDoc } from "../../src/core/search/rank";
import { cosine } from "../../src/core/search/vector";
import { mcnemarExact, rate, wilson } from "./stats";

/** relevant: 정답 문서의 id. 비어 있으면 정답이 없는 요청이다. */
export interface EvalQuery {
  id: string;
  query: string;
  relevant: string[];
  tag?: string;
}
/** hit: 화면과 같이 기준값을 적용한 상위 3건. rankHit: 기준값 없이 점수 순위만으로 본 상위 3건. */
/**
 * boundaryTie: 순위만으로 볼 때 3위와 4위의 점수가 같다. 이때 상위 3건은 문서의 나열 순서로 정해지므로,
 * 점수가 같은 문서들 사이에서 정답을 맨 뒤에 둘 때(tieWorst), 맨 앞에 둘 때(tieBest), 무작위로 섞을 때 적중할 확률(tieExpected)을 함께 구한다.
 */
export interface ModeResult {
  hit: boolean;
  rankHit: boolean;
  noMatch: boolean;
  topScore: number;
  boundaryTie: boolean;
  tieWorst: boolean;
  tieBest: boolean;
  tieExpected: number;
}
export interface QueryResult {
  id: string;
  answerable: boolean;
  tag?: string;
  semantic: ModeResult;
  keyword: ModeResult;
}

type Mode = "semantic" | "keyword";
const MODES: Mode[] = ["semantic", "keyword"];
const TOP = 3;

// rankDocuments와 같은 식, 같은 동점 처리(점수 내림차순, 같으면 색인 순서)
function rankAll(
  mode: Mode,
  query: string,
  vector: Float32Array,
  index: IndexedDoc[],
): { docId: string; score: number }[] {
  return index
    .map((d, i) => {
      const kw = keywordScore(query, d.text);
      const score =
        mode === "semantic"
          ? SEARCH.semanticWeight * cosine(vector, d.vector as Float32Array) +
            SEARCH.keywordWeight * kw
          : kw;
      return { docId: d.id, score, i };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i);
}

const choose = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  let c = 1;
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
  return c;
};

function tieStats(
  ranked: { docId: string; score: number }[],
  relevant: string[],
): Pick<ModeResult, "boundaryTie" | "tieWorst" | "tieBest" | "tieExpected"> {
  if (ranked.length <= TOP) {
    const hit = ranked.some((r) => relevant.includes(r.docId));
    return { boundaryTie: false, tieWorst: hit, tieBest: hit, tieExpected: hit ? 1 : 0 };
  }
  const edge = ranked[TOP - 1].score;
  const above = ranked.filter((r) => r.score > edge);
  const tied = ranked.filter((r) => r.score === edge);
  const boundaryTie = ranked[TOP].score === edge;
  if (above.some((r) => relevant.includes(r.docId)))
    return { boundaryTie, tieWorst: true, tieBest: true, tieExpected: 1 };
  const slots = TOP - above.length; // 점수가 같은 문서들이 차지하는 자리의 수
  const relevantTied = tied.filter((r) => relevant.includes(r.docId)).length;
  const others = tied.length - relevantTied;
  return {
    boundaryTie,
    tieWorst: relevantTied > 0 && others < slots,
    tieBest: relevantTied > 0,
    tieExpected: 1 - choose(others, slots) / choose(tied.length, slots),
  };
}

function judge(mode: Mode, q: EvalQuery, vector: Float32Array, index: IndexedDoc[]): ModeResult {
  const outcome = rankDocuments({
    query: q.query,
    queryVector: mode === "semantic" ? vector : null,
    index,
  });
  const ranked = rankAll(mode, q.query, vector, index);
  const inTop = (ids: string[]) => ids.slice(0, TOP).some((id) => q.relevant.includes(id));
  return {
    hit: inTop(outcome.hits.map((h) => h.docId)),
    rankHit: inTop(ranked.map((r) => r.docId)),
    noMatch: outcome.noMatch,
    topScore: ranked[0]?.score ?? 0,
    ...tieStats(ranked, q.relevant),
  };
}

export function evaluateQueries(args: {
  queries: EvalQuery[];
  queryVectors: Float32Array[];
  semanticIndex: IndexedDoc[];
  keywordIndex: IndexedDoc[];
}): QueryResult[] {
  const known = new Set(args.keywordIndex.map((d) => d.id));
  return args.queries.map((q, i) => {
    for (const id of q.relevant)
      if (!known.has(id)) throw new Error(`요청 ${q.id}: 색인에 없는 정답 ${id}`);
    return {
      id: q.id,
      answerable: q.relevant.length > 0,
      tag: q.tag,
      semantic: judge("semantic", q, args.queryVectors[i], args.semanticIndex),
      keyword: judge("keyword", q, args.queryVectors[i], args.keywordIndex),
    };
  });
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
function withInterval(hits: number, n: number): string {
  const ci = wilson(hits, n);
  return ci ? `${rate(hits, n)}  95% 구간 ${pct(ci.low)}~${pct(ci.high)}` : rate(hits, n);
}
const pText = (p: number): string => (p < 0.001 ? "p < 0.001" : `p = ${p.toFixed(3)}`);
function distribution(xs: number[]): string {
  if (xs.length === 0) return "(없음)";
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return `최소 ${s[0].toFixed(3)}  중앙 ${mid.toFixed(3)}  최대 ${s[s.length - 1].toFixed(3)}`;
}

export function formatReport(results: QueryResult[], tags?: string[]): string {
  const answerable = results.filter((r) => r.answerable);
  const unanswerable = results.filter((r) => !r.answerable);
  const lines: string[] = [];
  const count = (rs: QueryResult[], mode: Mode, key: "hit" | "rankHit") =>
    rs.filter((r) => r[mode][key]).length;

  for (const [key, label] of [
    ["hit", "상위 3건 적중률(기준값 적용)"],
    ["rankHit", "상위 3건 적중률(순위만)"],
  ] as const) {
    lines.push(label);
    for (const mode of MODES)
      lines.push(
        `  ${mode.padEnd(9)} ${withInterval(count(answerable, mode, key), answerable.length)}`,
      );
    const onlySemantic = answerable.filter((r) => r.semantic[key] && !r.keyword[key]).length;
    const onlyKeyword = answerable.filter((r) => !r.semantic[key] && r.keyword[key]).length;
    const both = answerable.filter((r) => r.semantic[key] && r.keyword[key]).length;
    const neither = answerable.length - onlySemantic - onlyKeyword - both;
    lines.push(
      `  짝지은 비교: 의미 검색만 적중 ${onlySemantic}, 키워드 검색만 적중 ${onlyKeyword}, 둘 다 적중 ${both}, 둘 다 실패 ${neither}, ${pText(mcnemarExact(onlySemantic, onlyKeyword))}`,
    );
    for (const tag of tags ?? []) {
      const tagged = answerable.filter((r) => r.tag === tag);
      lines.push(
        `  [${tag}] ${MODES.map((mode) => `${mode} ${withInterval(count(tagged, mode, key), tagged.length)}`).join("   ")}`,
      );
    }
  }

  lines.push("순위 동점의 영향(순위만, 정답이 있는 요청)");
  for (const mode of MODES) {
    const sum = (f: (m: ModeResult) => number) => answerable.reduce((t, r) => t + f(r[mode]), 0);
    lines.push(
      `  ${mode.padEnd(9)} 3위와 4위가 동점인 요청 ${sum((m) => (m.boundaryTie ? 1 : 0))}/${answerable.length}, 정답을 뒤에 둘 때 ${sum((m) => (m.tieWorst ? 1 : 0))}, 앞에 둘 때 ${sum((m) => (m.tieBest ? 1 : 0))}, 무작위 순서의 기댓값 ${sum((m) => m.tieExpected).toFixed(1)}`,
    );
  }

  lines.push('정답이 없는 요청이 "찾지 못함"으로 나온 건수');
  for (const mode of MODES)
    lines.push(
      `  ${mode.padEnd(9)} ${rate(unanswerable.filter((r) => r[mode].noMatch).length, unanswerable.length)}`,
    );
  lines.push('정답이 있는 요청이 "찾지 못함"으로 나온 건수');
  for (const mode of MODES)
    lines.push(
      `  ${mode.padEnd(9)} ${rate(answerable.filter((r) => r[mode].noMatch).length, answerable.length)}`,
    );

  lines.push("1위 점수 분포");
  for (const mode of MODES) {
    const th = SEARCH.thresholds[mode];
    lines.push(`  [${mode}] 기준값 high ${th.high} / medium ${th.medium}`);
    lines.push(`    정답이 있는 요청: ${distribution(answerable.map((r) => r[mode].topScore))}`);
    lines.push(`    정답이 없는 요청: ${distribution(unanswerable.map((r) => r[mode].topScore))}`);
  }
  return lines.join("\n");
}

/** 요청 문장에 사업의 이름이 그대로 들어 있으면 "same", 다른 표현으로 썼으면 "paraphrase". 공백은 무시한다. */
export function wordingOf(query: string, subjects: string[]): "same" | "paraphrase" {
  const squash = (s: string) => s.replace(/\s/g, "");
  const q = squash(query);
  return subjects.some((s) => q.includes(squash(s))) ? "same" : "paraphrase";
}

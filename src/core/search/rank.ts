import { EMBEDDING, SEARCH } from "../../config";
import { decodeVector } from "../dataFile";
import type { GianDocument } from "../types";
import { flattenBody } from "./docText";
import { keywordScore, normalize } from "./keyword";
import { cosine } from "./vector";

export interface IndexedDoc {
  id: string;
  text: string;
  vector: Float32Array | null;
}
export interface SearchHit {
  docId: string;
  score: number;
  level: "high" | "medium";
}
export interface SearchOutcome {
  mode: "semantic" | "keyword";
  hits: SearchHit[];
  noMatch: boolean;
}

export function buildIndex(docs: GianDocument[], useVectors: boolean): IndexedDoc[] {
  return docs.map((d) => ({
    id: d.id,
    text: `${d.title}\n${flattenBody(d.body)}`,
    vector: useVectors ? decodeVector(d.vector, EMBEDDING.dim) : null,
  }));
}

export function rankDocuments(args: {
  query: string;
  queryVector: Float32Array | null;
  index: IndexedDoc[];
}): SearchOutcome {
  const { query, queryVector, index } = args;
  const semantic =
    queryVector !== null && index.length > 0 && index.every((d) => d.vector !== null);
  const mode = semantic ? "semantic" : "keyword";
  const noMatch: SearchOutcome = { mode, hits: [], noMatch: true };
  if (normalize(query) === "" || index.length === 0) return noMatch;

  const th = SEARCH.thresholds[mode];
  const ranked = index
    .map((d, i) => {
      const kw = keywordScore(query, d.text);
      const score = semantic
        ? SEARCH.semanticWeight * cosine(queryVector, d.vector as Float32Array) +
          SEARCH.keywordWeight * kw
        : kw;
      return { docId: d.id, score, i };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i);

  if (ranked[0].score < th.medium) return noMatch;

  const aboveMedium = ranked.filter((r) => r.score >= th.medium).length;
  const count = Math.min(
    SEARCH.maxResults,
    Math.max(aboveMedium, SEARCH.minResults),
    ranked.length,
  );
  const hits = ranked.slice(0, count).map((r): SearchHit => ({
    docId: r.docId,
    score: r.score,
    level: r.score >= th.high ? "high" : "medium",
  }));
  return { mode, hits, noMatch: false };
}

import { describe, expect, it } from "vitest";
import type { IndexedDoc } from "../../src/core/search/rank";
import {
  evaluateQueries,
  formatReport,
  wordingOf,
  type EvalQuery,
  type QueryResult,
} from "./searchEval";

const v = (x: number, y: number) => new Float32Array([x, y]);
const docs: [string, string, Float32Array][] = [
  ["d1", "코딩 캠프 운영 계획", v(1, 0)],
  ["d2", "독서 토론 계획", v(0, 1)],
  ["d3", "체육 대회", v(0, 1)],
  ["d4", "진로 특강", v(0, 1)],
  ["d5", "동아리 발표회", v(0, 1)],
];
const semanticIndex: IndexedDoc[] = docs.map(([id, text, vector]) => ({ id, text, vector }));
const keywordIndex: IndexedDoc[] = docs.map(([id, text]) => ({ id, text, vector: null }));
const run = (queries: EvalQuery[], vectors: Float32Array[]) =>
  evaluateQueries({ queries, queryVectors: vectors, semanticIndex, keywordIndex });

describe("evaluateQueries", () => {
  it("정답이 상위 3건 안에 있으면 hit와 rankHit가 참이다", () => {
    const [r] = run([{ id: "q-1", query: "코딩 캠프", relevant: ["d1"] }], [v(1, 0)]);
    expect(r.answerable).toBe(true);
    expect(r.semantic).toMatchObject({ hit: true, rankHit: true, noMatch: false });
    expect(r.keyword).toMatchObject({ hit: true, rankHit: true, noMatch: false });
    expect(r.keyword.topScore).toBe(1);
  });

  it("1위 점수가 기준값보다 낮으면 hit는 거짓이고 noMatch는 참이지만 rankHit는 순위로 판정한다", () => {
    // 글자쌍 7개 중 "코딩" 하나만 겹쳐서 키워드 점수가 기준값보다 낮다
    const [r] = run([{ id: "q-2", query: "가나다라마바 코딩", relevant: ["d1"] }], [v(0.3, 1)]);
    expect(r.keyword).toMatchObject({ hit: false, rankHit: true, noMatch: true });
    expect(r.keyword.topScore).toBeCloseTo(1 / 7, 6);
    // 의미 검색에서는 다른 문서 네 건의 점수가 더 높아서 정답이 상위 3건 밖이다
    expect(r.semantic).toMatchObject({ hit: false, rankHit: false, noMatch: false });
  });

  it("정답이 없는 요청은 answerable이 거짓이다", () => {
    const [r] = run([{ id: "q-3", query: "급식실 소독", relevant: [] }], [v(1, 1)]);
    expect(r.answerable).toBe(false);
    expect(r.keyword.hit).toBe(false);
    expect(r.keyword.noMatch).toBe(true);
  });

  it("tag를 결과에 그대로 옮긴다", () => {
    const [r] = run([{ id: "q-4", query: "코딩 캠프", relevant: ["d1"], tag: "same" }], [v(1, 0)]);
    expect(r.tag).toBe("same");
  });

  it("색인에 없는 정답 id가 있으면 요청 id를 알리며 중단한다", () => {
    expect(() => run([{ id: "q-9", query: "가", relevant: ["없음"] }], [v(1, 0)])).toThrow(
      "요청 q-9: 색인에 없는 정답 없음",
    );
  });
});

describe("순위 동점", () => {
  // 네 문서의 키워드 점수가 모두 1이어서 3위와 4위가 동점이다
  const tied: IndexedDoc[] = ["계획", "보고", "품의", "결과"].map((t, i) => ({
    id: `t${i + 1}`,
    text: `코딩 캠프 ${t}`,
    vector: v(1, 0),
  }));
  const runTied = (relevant: string[]) =>
    evaluateQueries({
      queries: [{ id: "q", query: "코딩 캠프", relevant }],
      queryVectors: [v(1, 0)],
      semanticIndex: tied,
      keywordIndex: tied.map((d) => ({ ...d, vector: null })),
    })[0].keyword;

  it("정답이 동점 문서 중 맨 뒤에 있으면 순위로는 놓치지만 앞에 두면 적중한다", () => {
    const r = runTied(["t4"]);
    expect(r).toMatchObject({ rankHit: false, boundaryTie: true, tieWorst: false, tieBest: true });
    expect(r.tieExpected).toBeCloseTo(0.75, 6); // 1 − C(3,3)/C(4,3)
  });
  it("정답이 맨 앞에 있어도 뒤에 두면 놓칠 수 있다", () => {
    const r = runTied(["t1"]);
    expect(r).toMatchObject({ rankHit: true, tieWorst: false, tieBest: true });
    expect(r.tieExpected).toBeCloseTo(0.75, 6);
  });
  it("동점 문서 중 정답이 둘이면 어떤 순서에서도 적중한다", () => {
    const r = runTied(["t1", "t4"]);
    expect(r).toMatchObject({ tieWorst: true, tieBest: true });
    expect(r.tieExpected).toBe(1);
  });
  it("3위와 4위의 점수가 다르면 동점이 아니고 순위 판정과 같다", () => {
    const [r] = run([{ id: "q-1", query: "코딩 캠프", relevant: ["d1"] }], [v(1, 0)]);
    expect(r.keyword).toMatchObject({
      rankHit: true,
      tieWorst: true,
      tieBest: true,
      tieExpected: 1,
    });
  });
});

const mode = (
  hit: boolean,
  topScore = 0.5,
  tie?: { worst: boolean; best: boolean; expected: number },
) => ({
  hit,
  rankHit: hit,
  noMatch: !hit,
  topScore,
  boundaryTie: tie !== undefined,
  tieWorst: tie?.worst ?? hit,
  tieBest: tie?.best ?? hit,
  tieExpected: tie?.expected ?? (hit ? 1 : 0),
});
const result = (id: string, semantic: boolean, keyword: boolean, tag?: string): QueryResult => ({
  id,
  answerable: true,
  tag,
  semantic: mode(semantic),
  keyword: mode(keyword),
});

describe("formatReport", () => {
  const results: QueryResult[] = [
    result("a", true, true, "same"),
    result("b", true, false, "same"),
    result("c", false, false, "same"),
    { id: "n", answerable: false, semantic: mode(false, 0.3), keyword: mode(false, 0.1) },
  ];

  it("방식별 적중률과 95% 구간을 적는다", () => {
    const report = formatReport(results);
    expect(report).toContain("2/3 (66.7%)");
    expect(report).toContain("1/3 (33.3%)");
    expect(report).toMatch(/95% 구간 \d+\.\d%~\d+\.\d%/);
  });

  it("짝지은 비교의 네 칸 건수와 p값을 적는다", () => {
    const report = formatReport(results);
    expect(report).toContain("의미 검색만 적중 1");
    expect(report).toContain("키워드 검색만 적중 0");
    expect(report).toContain("둘 다 적중 1");
    expect(report).toContain("둘 다 실패 1");
    expect(report).toContain("p = 1.000");
  });

  it("p값이 0.001보다 작으면 p < 0.001로 적는다", () => {
    const many = Array.from({ length: 15 }, (_x, i) => result(`s${i}`, true, false));
    expect(formatReport(many)).toContain("p < 0.001");
  });

  it("정답이 없는 요청이 찾지 못함으로 나온 건수를 적는다", () => {
    expect(formatReport(results)).toContain("1/1 (100.0%)");
  });

  it("한 구분의 요청이 0건이어도 0/0 (-)로 적는다", () => {
    const report = formatReport(results, ["same", "paraphrase"]);
    expect(report).toContain("[paraphrase]");
    expect(report).toContain("0/0 (-)");
  });

  it("순위 동점의 영향을 방식별로 적는다", () => {
    const tie = { worst: false, best: true, expected: 0.75 };
    const rs: QueryResult[] = [
      { id: "a", answerable: true, semantic: mode(true), keyword: mode(true, 1, tie) },
      { id: "b", answerable: true, semantic: mode(true), keyword: mode(false, 1, tie) },
    ];
    const report = formatReport(rs);
    expect(report).toContain(
      "keyword   3위와 4위가 동점인 요청 2/2, 정답을 뒤에 둘 때 0, 앞에 둘 때 2, 무작위 순서의 기댓값 1.5",
    );
    expect(report).toContain(
      "semantic  3위와 4위가 동점인 요청 0/2, 정답을 뒤에 둘 때 2, 앞에 둘 때 2, 무작위 순서의 기댓값 2.0",
    );
  });

  it("요청이 하나도 없어도 오류 없이 적는다", () => {
    expect(formatReport([])).toContain("0/0 (-)");
  });
});

describe("wordingOf", () => {
  it("사업의 이름이 요청에 그대로 있으면 same이다", () =>
    expect(wordingOf("코딩캠프 간식비 지급", ["코딩 캠프"])).toBe("same"));
  it("사업의 이름이 없으면 paraphrase이다", () =>
    expect(wordingOf("프로그래밍 교실 간식 산 거", ["코딩 캠프"])).toBe("paraphrase"));
  it("사업이 여러 개이면 하나만 들어 있어도 same이다", () =>
    expect(wordingOf("과학 탐구 대회 계획", ["코딩 캠프", "과학 탐구 대회"])).toBe("same"));
});

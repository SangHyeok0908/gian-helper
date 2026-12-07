import { describe, expect, it } from "vitest";
import { mcnemarExact, rate, wilson } from "./stats";

describe("wilson", () => {
  it("27/30의 95% 구간을 구한다", () => {
    const ci = wilson(27, 30)!;
    expect(ci.low).toBeCloseTo(0.744, 3);
    expect(ci.high).toBeCloseTo(0.965, 3);
  });
  it("요청이 없으면 null이다", () => expect(wilson(0, 0)).toBeNull());
  it("전부 적중해도 구간이 0과 1 사이에 있다", () => {
    const ci = wilson(10, 10)!;
    expect(ci.high).toBeLessThanOrEqual(1);
    expect(ci.low).toBeGreaterThan(0.6);
  });
});

describe("mcnemarExact", () => {
  it("8건 대 1건이면 p는 0.0390625이다", () =>
    expect(mcnemarExact(8, 1)).toBeCloseTo(0.0390625, 7));
  it("1건 대 0건이면 p는 1이다", () => expect(mcnemarExact(1, 0)).toBe(1));
  it("차이가 없으면 p는 1이다", () => {
    expect(mcnemarExact(0, 0)).toBe(1);
    expect(mcnemarExact(5, 5)).toBe(1);
  });
  it("순서를 바꿔도 같다", () => expect(mcnemarExact(1, 8)).toBe(mcnemarExact(8, 1)));
});

describe("rate", () => {
  it("건수와 백분율을 함께 적는다", () => expect(rate(27, 30)).toBe("27/30 (90.0%)"));
  it("요청이 없으면 백분율을 적지 않는다", () => expect(rate(0, 0)).toBe("0/0 (-)"));
});

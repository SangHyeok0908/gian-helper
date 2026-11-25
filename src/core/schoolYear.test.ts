import { describe, expect, it } from "vitest";
import { schoolYearOf } from "./schoolYear";

describe("schoolYearOf", () => {
  it("starts the school year on March 1 in local time", () => {
    expect(schoolYearOf(new Date(2026, 10, 25))).toBe(2026);
    expect(schoolYearOf(new Date(2027, 1, 28))).toBe(2026);
    expect(schoolYearOf(new Date(2027, 2, 1))).toBe(2027);
    expect(schoolYearOf(new Date(2027, 0, 1))).toBe(2026);
  });
});

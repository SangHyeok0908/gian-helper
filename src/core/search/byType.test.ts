import { describe, expect, it } from "vitest";
import type { GianDocument } from "../types";
import { recentOfType } from "./byType";

const doc = (id: string, typeId: string, producedOn?: string): GianDocument => ({
  id,
  typeId,
  producedOn,
  title: id,
  body: null,
  fields: [],
  schoolYear: 2025,
  vector: "",
});

describe("recentOfType", () => {
  const docs = [
    doc("a", "plan", "2024-05-01"),
    doc("b", "fee", "2025-01-01"),
    doc("c", "plan"),
    doc("d", "plan", "2025-03-02"),
    doc("e", "plan", "2024-09-01"),
  ];

  it("keeps only the type and puts the most recent first, undated last", () => {
    expect(recentOfType(docs, "plan", 10).map((d) => d.id)).toEqual(["d", "e", "a", "c"]);
  });

  it("stops at the limit", () => {
    expect(recentOfType(docs, "plan", 2).map((d) => d.id)).toEqual(["d", "e"]);
  });

  it("returns nothing for a type without documents", () => {
    expect(recentOfType(docs, "report", 10)).toEqual([]);
  });
});

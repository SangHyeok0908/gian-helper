import type { AuthoredFieldDef } from "../lib/markup";

export interface BudgetItem {
  label: string;
  unit: number;
  qty: number;
  unitLabel: string;
}

/** One fictional school event; the plan, fee request and result report of the same event are all derived from it. */
export interface EventSpec {
  key: string;
  subject: string;
  year: number;
  dept: string;
  date: [number, number, number];
  time: string;
  audience: string;
  place: string;
  purpose: string;
  program: string;
  items: BudgetItem[];
  schedule?: [string, string][];
  instructor: { affil: string; hours: number; rate: number; trip: number };
  feeTitle: string;
  fund: string;
  actual: string;
  achievement: string;
  improvement: string;
  ratio: number;
}

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export const LETTERS = ["가", "나", "다", "라", "마", "바", "사", "아"];

export const won = (n: number): string => `${n.toLocaleString("en-US")}원`;
export const itemAmount = (i: BudgetItem): number => i.unit * i.qty;
export const total = (items: BudgetItem[]): number => items.reduce((s, i) => s + itemAmount(i), 0);
export const calc = (i: BudgetItem): string => `${won(i.unit)} × ${i.qty}${i.unitLabel}`;

export function dateText(e: EventSpec): string {
  const [y, m, d] = e.date;
  return `${y}. ${m}. ${d}.(${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}) ${e.time}`;
}

/** ISO date `days` after (or before, if negative) the event day. */
export function shiftedIso(e: EventSpec, days: number): string {
  const [y, m, d] = e.date;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const docId = (n: number): string => `d-${String(n).padStart(4, "0")}`;

export const f = (
  key: string,
  kind: AuthoredFieldDef["kind"],
  label: string,
  fill: AuthoredFieldDef["fill"] = "input",
): AuthoredFieldDef => ({ key, kind, label, fill });
export const YEAR_FIELD = f("schoolYear", "schoolYear", "학년도", "auto");
export const SUBJECT_FIELD = f("subject", "subject", "행사명");

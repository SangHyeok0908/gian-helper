import type { Block, Loc, MaskCategory } from "../types";
import { getUnitText, listUnits } from "../units";

export interface PiiCandidate { loc: Loc; category: MaskCategory; text: string }

interface Hit { start: number; end: number; category: MaskCategory }

const NOT_NAMES = new Set(["교사", "부서", "업무", "학생", "선생", "강사", "기관", "위원"]);
const ROLE_NAME = /(?:(?:담당 교사|담당자|담당|강사|성명|교사|대표)\s*[:：]\s*|예금주\s+)([가-힣]{2,4})(?![가-힣])/g;
const ADDRESS = /(?:[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|도)\s)?(?:[가-힣]+(?:시|군|구)\s)+[가-힣0-9]+(?:로|길)\s?\d+(?:-\d+)?/g;
const LABELED_ACCOUNT = /(?:계좌|입금)\D{0,15}(\d{10,14})/g;

function digitCount(s: string): number {
  return s.replace(/\D/g, "").length;
}

function* matches(re: RegExp, text: string): Generator<RegExpExecArray> {
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = r.exec(text))) {
    if (m[0] === "") r.lastIndex++;
    else yield m;
  }
}

function findHits(text: string, names: string[]): Hit[] {
  const hits: Hit[] = [];
  const add = (start: number, end: number, category: MaskCategory) => {
    if (hits.some((h) => start < h.end && h.start < end)) return;
    hits.push({ start, end, category });
  };
  for (const m of matches(/\b\d{6}-[1-4]\d{6}\b/, text)) add(m.index, m.index + m[0].length, "rrn");
  for (const re of [/\b0\d{1,2}-\d{3,4}-\d{4}\b/, /\b01[016789]\d{7,8}\b/]) {
    for (const m of matches(re, text)) add(m.index, m.index + m[0].length, "phone");
  }
  for (const m of matches(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, text)) add(m.index, m.index + m[0].length, "email");
  for (const m of matches(/\b\d{2,6}(?:-\d{2,6}){2,3}\b/, text)) {
    const n = digitCount(m[0]);
    if (n >= 10 && n <= 14) add(m.index, m.index + m[0].length, "account");
  }
  for (const m of matches(LABELED_ACCOUNT, text)) add(m.index + m[0].length - m[1].length, m.index + m[0].length, "account");
  for (const m of matches(ADDRESS, text)) add(m.index, m.index + m[0].length, "address");
  for (const name of names) {
    if (name.length < 2) continue;
    for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + name.length)) add(i, i + name.length, "name");
  }
  for (const m of matches(ROLE_NAME, text)) {
    if (NOT_NAMES.has(m[1])) continue;
    add(m.index + m[0].length - m[1].length, m.index + m[0].length, "name");
  }
  return hits.sort((a, b) => a.start - b.start);
}

export function detectPii(content: { title: string; body: Block[] | null }, names: string[]): PiiCandidate[] {
  const out: PiiCandidate[] = [];
  for (const ref of listUnits(content)) {
    const text = getUnitText(content, ref);
    for (const h of findHits(text, names)) {
      out.push({ loc: { ...ref, start: h.start, end: h.end }, category: h.category, text: text.slice(h.start, h.end) });
    }
  }
  return out;
}

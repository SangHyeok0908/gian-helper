// Numbers with a 원 or 명 unit ("30명", "1,200,000원"). A digit or comma right before the match
// means it is the tail of a longer number ("130명", "11,200,000원"), so it does not count.
const NUMBER_WITH_UNIT = /(?<![\d,])\d[\d,]*(?:원|명)/g;

export interface NumberMatch {
  text: string;
  start: number;
  end: number;
}

export function findNumbers(text: string): NumberMatch[] {
  return [...text.matchAll(NUMBER_WITH_UNIT)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

export const numberTokens = (text: string): string[] => findNumbers(text).map((m) => m.text);

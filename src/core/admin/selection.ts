import type { RegisterRowData } from "./types";

export type RowFlag = "receipt" | "sensitive" | "accounting";
export const FLAG_LABELS: Record<RowFlag, string> = {
  receipt: "접수",
  sensitive: "민감 업무",
  accounting: "반복 회계",
};
export interface SelectionRules {
  sensitiveWords: string[];
  picksPerGroup: number;
}

/** 표지 순서: receipt, sensitive, accounting. 회계는 앞 공백을 뗀 제목이 괄호(반각 또는 전각)로 시작하는 경우. */
export function rowFlags(row: RegisterRowData, rules: SelectionRules): RowFlag[] {
  const flags: RowFlag[] = [];
  if (row.cols["결재유형"] === "접수") flags.push("receipt");
  if (rules.sensitiveWords.some((w) => row.title.includes(w))) flags.push("sensitive");
  const head = row.title.trimStart()[0];
  if (head === "(" || head === "（") flags.push("accounting");
  return flags;
}

/** 연도·학기·회차 같은 숫자를 지워 같은 일을 하는 제목을 한 묶음으로 본다. */
export function groupKey(title: string): string {
  return title
    .replace(/\d+(?:학년도|년도|년|학기|월|일|차|회|기)?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 표지 없는 행만 묶고, 묶음마다 등록일이 늦은 순(같으면 입력 순서)으로 picksPerGroup건의 문서번호를 고른다. */
export function initialPicks(rows: RegisterRowData[], rules: SelectionRules): Set<string> {
  const groups = new Map<string, { row: RegisterRowData; index: number }[]>();
  rows.forEach((row, index) => {
    if (rowFlags(row, rules).length > 0) return;
    const key = groupKey(row.title);
    const list = groups.get(key);
    if (list) list.push({ row, index });
    else groups.set(key, [{ row, index }]);
  });
  const picks = new Set<string>();
  for (const list of groups.values()) {
    list.sort((a, b) =>
      a.row.producedOn === b.row.producedOn
        ? a.index - b.index
        : a.row.producedOn < b.row.producedOn
          ? 1
          : -1,
    );
    for (const { row } of list.slice(0, rules.picksPerGroup)) picks.add(row.docNumber);
  }
  return picks;
}

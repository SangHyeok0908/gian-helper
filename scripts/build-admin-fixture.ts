import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eventPlans } from "../fixtures/authoring/eventPlans";
import { instructorFees } from "../fixtures/authoring/instructorFees";
import { resultReports } from "../fixtures/authoring/resultReports";
import { rawContent, type AuthoredDoc } from "../fixtures/lib/markup";
import { buildOdt } from "../fixtures/lib/odt";
import { REGISTER_COLUMNS, type RegisterColumn } from "../src/core/admin/types";

const OUT = "fixtures/admin";
const SOURCES = join(OUT, "sources");
const SCHOOL = "가상고등학교";
const SOURCE_IDS = ["d-0001", "d-0015", "d-0027"];

const authored: AuthoredDoc[] = [...eventPlans, ...instructorFees, ...resultReports];
const serial = (id: string): number => Number(id.slice(2));
const docNumberOf = (d: AuthoredDoc): string => d.docNumber ?? `${SCHOOL}-${10000 + serial(d.id)}`;

type Row = Record<RegisterColumn, string>;
const DISCLOSURE = ["부분공개", "비공개", "공개"];
function row(partial: Partial<Row> & Pick<Row, "문서번호" | "제목" | "등록일자">): Row {
  return {
    결재유형: "생산",
    "기안(접수)자": "이가상",
    결재권자: "박가상",
    연계유형: "일반",
    공개구분: "공개",
    공개제한근거: "",
    "수신(발신)자": "내부결재",
    처리상태: "완료",
    게시여부: "미게시",
    공람여부: "미공람",
    최초발송일자: "",
    ...partial,
  };
}

const rows: Row[] = authored.map((d) => {
  const disclosure = DISCLOSURE[(serial(d.id) - 1) % 3];
  return row({
    문서번호: docNumberOf(d),
    제목: rawContent(d).title,
    등록일자: `${d.producedOn} 10:00`,
    연계유형: d.typeId === "instructor-fee" ? "지출품의" : "일반",
    공개구분: disclosure,
    공개제한근거: disclosure === "공개" ? "" : "6호",
  });
});
let next = 10000 + authored.length;
const num = (): string => `${SCHOOL}-${++next}`;
for (const [i, title] of [
  "[가상교육청] 2025학년도 과학 탐구 대회 개최 안내",
  "[가상교육청] 2025학년도 진로 직업 체험 박람회 참가 안내",
  "[가상교육청] 2025년 학교 안전 점검 계획 안내",
  "[가상교육청] 2025학년도 2학기 독서 토론 대회 운영 안내",
].entries()) {
  rows.push(
    row({
      문서번호: num(),
      결재유형: "접수",
      제목: title,
      등록일자: `2025-09-${String(10 + i * 3).padStart(2, "0")} 10:00`,
      "수신(발신)자": "가상교육청",
    }),
  );
}
for (const [i, title] of [
  "2025학년도 학교폭력 예방 교육 계획",
  "2025학년도 학생 상담 주간 운영 계획",
  "2025학년도 교원 인사 자문위원회 개최 계획",
].entries()) {
  rows.push(
    row({
      문서번호: num(),
      제목: title,
      등록일자: `2025-10-${String(6 + i * 7).padStart(2, "0")} 10:00`,
      공개구분: "비공개",
      공개제한근거: "6호",
    }),
  );
}
for (const [i, title] of [
  "(자동이체) 2025년 9월 전기요금 납부",
  "(자동이체) 2025년 9월 수도요금 납부",
  "(자동이체) 2025년 9월 통신요금 납부",
].entries()) {
  rows.push(
    row({
      문서번호: num(),
      제목: title,
      등록일자: `2025-09-${String(25 + i).padStart(2, "0")} 10:00`,
      연계유형: "지출결의",
      공개구분: i === 0 ? "부분공개" : "공개",
      공개제한근거: i === 0 ? "6호, 7호" : "",
    }),
  );
}
rows.push(
  row({ 문서번호: num(), 제목: "2023학년도 코딩 캠프 운영 계획", 등록일자: "2023-07-03 10:00" }),
);

const cell = (v: string): string => (/[,"\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const csv =
  [
    REGISTER_COLUMNS.join(","),
    ...rows.map((r) => REGISTER_COLUMNS.map((c) => cell(r[c])).join(",")),
  ].join("\n") + "\n";

mkdirSync(OUT, { recursive: true });
const utf8Path = join(OUT, "register-2026-11.utf8.csv");
writeFileSync(utf8Path, csv);
writeFileSync(
  join(OUT, "register-2026-11.csv"),
  execFileSync("iconv", ["-f", "UTF-8", "-t", "CP949", utf8Path], { maxBuffer: 1 << 24 }),
);

rmSync(SOURCES, { recursive: true, force: true });
mkdirSync(SOURCES, { recursive: true });
for (const id of SOURCE_IDS) {
  const d = authored.find((a) => a.id === id);
  if (!d) throw new Error(`missing ${id}`);
  const raw = rawContent(d);
  const docNumber = docNumberOf(d);
  writeFileSync(
    join(SOURCES, `(${docNumber} (본문)) ${raw.title}.odt`),
    buildOdt({ title: raw.title, docNumber, body: raw.body ?? [] }),
  );
}
console.log(`${rows.length} register rows, ${SOURCE_IDS.length} sources written`);

// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bodyTag, buildRealCorpus, type RealDoc } from "./realCorpus";

const HEADER =
  "문서번호,결재유형,제목,기안(접수)자,결재권자,등록일자,연계유형,공개구분,공개제한근거,수신(발신)자,처리상태,게시여부,공람여부,최초발송일자";
const row = (no: string, title: string) =>
  `${no},생산,${title},이가상,박가상,2025-09-01 10:00,일반,부분공개,6호,내부결재,완료,미게시,미공람,`;
const csv = (...rows: string[]) => new TextEncoder().encode([HEADER, ...rows].join("\n") + "\n");
const SOURCE = "(가상고등학교-10001 (본문)) 2025학년도 2학기 AI 해커톤 운영 계획.odt";
const odt = new Uint8Array(readFileSync(`fixtures/admin/sources/${SOURCE}`));
const plan = row("가상고등학교-10001", "2025학년도 2학기 AI 해커톤 운영 계획");

describe("buildRealCorpus", () => {
  it("결재취소 문서, 문서번호가 같은 행, 빈 행을 색인에 넣지 않고 건수를 알린다", () => {
    const { docs, skipped } = buildRealCorpus({
      registers: [
        csv(
          plan,
          row("가상고등학교-10002", "[결재취소]2025학년도 코딩 캠프 운영 계획"),
          plan,
          ",,,,,,,,,,,,,",
          row("가상고등학교-10003", "2025학년도 진로 특강 운영 계획"),
        ),
      ],
      bodies: [],
    });
    expect(docs.map((d) => d.id)).toEqual(["가상고등학교-10001", "가상고등학교-10003"]);
    expect(skipped).toMatchObject({ cancelled: 1, duplicate: 1, invalidRow: 1 });
  });

  it("두 등록대장에 같은 문서번호가 있으면 한 건만 넣는다", () => {
    const { docs, skipped } = buildRealCorpus({ registers: [csv(plan), csv(plan)], bodies: [] });
    expect(docs).toHaveLength(1);
    expect(skipped.duplicate).toBe(1);
  });

  it("등록대장에 있는 문서의 본문 파일을 붙인다", () => {
    const { docs } = buildRealCorpus({
      registers: [csv(plan)],
      bodies: [{ fileName: SOURCE, bytes: odt }],
    });
    expect(docs[0].title).toBe("2025학년도 2학기 AI 해커톤 운영 계획");
    expect(docs[0].body!.length).toBeGreaterThan(0);
  });

  it("본문 파일이 없는 문서는 제목만으로 넣는다", () => {
    const { docs } = buildRealCorpus({ registers: [csv(plan)], bodies: [] });
    expect(docs[0].body).toBeNull();
  });

  it("등록대장에 없는 문서번호의 본문 파일은 넣지 않는다", () => {
    const { docs, skipped } = buildRealCorpus({
      registers: [csv(row("가상고등학교-10003", "2025학년도 진로 특강 운영 계획"))],
      bodies: [{ fileName: SOURCE, bytes: odt }],
    });
    expect(docs).toHaveLength(1);
    expect(docs[0].body).toBeNull();
    expect(skipped.bodyWithoutRow).toBe(1);
  });

  it("읽을 수 없는 본문 파일이면 제목만으로 넣는다", () => {
    const { docs, skipped } = buildRealCorpus({
      registers: [csv(plan)],
      bodies: [{ fileName: SOURCE, bytes: new Uint8Array([1, 2, 3]) }],
    });
    expect(docs[0].body).toBeNull();
    expect(skipped.unreadableBody).toBe(1);
  });

  it("한 문서번호에 본문 파일이 여러 개이면 파일 이름의 순서로 읽을 수 있는 첫 파일을 쓴다", () => {
    const copy = SOURCE.replace(".odt", " (1).odt");
    const { docs, skipped } = buildRealCorpus({
      registers: [csv(plan)],
      bodies: [
        { fileName: copy, bytes: new Uint8Array([1, 2, 3]) },
        { fileName: SOURCE, bytes: odt },
      ],
    });
    expect(docs[0].body).not.toBeNull();
    expect(skipped.unreadableBody).toBe(0);
  });
});

describe("bodyTag", () => {
  const docs: RealDoc[] = [
    { id: "a", title: "가", body: [{ type: "p", text: "본문" }] },
    { id: "b", title: "나", body: null },
  ];
  it("정답 문서의 본문 유무로 구분한다", () => {
    expect(bodyTag(["a"], docs)).toBe("body");
    expect(bodyTag(["b"], docs)).toBe("title-only");
    expect(bodyTag(["a", "b"], docs)).toBe("mixed");
  });
});

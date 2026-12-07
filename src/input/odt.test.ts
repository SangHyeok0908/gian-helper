// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { hackathon } from "../../fixtures/authoring/reference";
import { sourcePath } from "../../fixtures/admin/sources";
import { rawContent } from "../../fixtures/lib/markup";
import type { Block } from "../core/types";
import { docNumberFromFileName, odtToContent } from "./odt";

const p = (text: string): Block => ({ type: "p", text });
const NS = `xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"`;
const wrap = (inner: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS} office:version="1.2"><office:body><office:text>${inner}</office:text></office:body></office:document-content>`;
const zipContent = (xml: string): Uint8Array =>
  zipSync({
    mimetype: strToU8("application/vnd.oasis.opendocument.text"),
    "content.xml": strToU8(xml),
  });

const BODY = "NormalField2¡본문¡본문을 입력하십시오¡T¡T";
const handWritten = wrap(
  `<text:p>앞글자<text:bookmark-start text:name="${BODY}"/>본문 시작</text:p>` +
    `<text:p><text:s text:c="3"/>가. 일시</text:p>` +
    `<text:p>나.<text:tab/>대상</text:p>` +
    `<text:list><text:list-item><text:p>목록 문단</text:p></text:list-item></text:list>` +
    `<table:table><table:table-column/>` +
    `<table:table-header-rows><table:table-row>` +
    `<table:table-cell table:number-columns-spanned="2"><text:p>항목</text:p></table:table-cell><table:covered-table-cell/>` +
    `<table:table-cell><text:p>금액</text:p></table:table-cell></table:table-row></table:table-header-rows>` +
    `<table:table-row>` +
    `<table:table-cell table:number-rows-spanned="2"><text:p>합계</text:p></table:table-cell>` +
    `<table:table-cell><text:p>a</text:p><text:p>b</text:p></table:table-cell>` +
    `<table:table-cell><table:table><table:table-row><table:table-cell><text:p>x</text:p></table:table-cell><table:table-cell><text:p>y</text:p></table:table-cell></table:table-row></table:table></table:table-cell></table:table-row>` +
    `<table:table-row><table:covered-table-cell/><table:table-cell><text:p>c</text:p></table:table-cell><table:table-cell><text:p/></table:table-cell></table:table-row>` +
    `</table:table>` +
    `<text:p>본문 끝<draw:frame><draw:image/><text:p>그림 글자</text:p></draw:frame><text:bookmark-end text:name="${BODY}"/>뒷글자</text:p>` +
    `<text:p><text:bookmark text:name="CellField102¡문서번호¡F"/> 가상-1 </text:p>`,
);

describe("odtToContent", () => {
  it("parses the fixture source into the authored body without head or footer", () => {
    const hack = odtToContent(new Uint8Array(readFileSync(sourcePath("가상고등학교-10001"))));
    expect(hack.body).toEqual(rawContent(hackathon).body);
    expect(hack.docNumber).toBe("가상고등학교-10001");
    expect(JSON.stringify(hack.body)).not.toMatch(/박가상|최가상|02-0000-0000|가상 표어/);
  });

  it("parses a hand-written content.xml", () => {
    const r = odtToContent(zipContent(handWritten));
    expect(r.body).toEqual([
      p("본문 시작"),
      p("   가. 일시"),
      p("나.\t대상"),
      p("목록 문단"),
      {
        type: "table",
        rows: [
          [
            { text: "항목", header: true, colSpan: 2 },
            { text: "금액", header: true },
          ],
          [{ text: "합계", rowSpan: 2 }, { text: "a\nb" }, { text: "x y" }],
          [{ text: "c" }, { text: "" }],
        ],
      },
      p("본문 끝"),
    ]);
    expect(r.docNumber).toBe("가상-1");
  });

  // K-에듀파인은 본문의 표를 문단 안의 글상자(draw:frame > draw:text-box)에 넣어 저장하기도 한다.
  it("keeps a table that sits in a text box anchored in a body paragraph, in reading order", () => {
    const cell = (text: string, attrs = ""): string =>
      `<table:table-cell${attrs}><text:p>${text}</text:p></table:table-cell>`;
    const boxed =
      `<draw:frame><draw:text-box><table:table><table:table-column/>` +
      `<table:table-row>${cell("구성", ` table:number-rows-spanned="2"`)}${cell("성명")}</table:table-row>` +
      `<table:table-row><table:covered-table-cell/>${cell("소속")}</table:table-row>` +
      `</table:table></draw:text-box></draw:frame>`;
    const table: Block = {
      type: "table",
      rows: [[{ text: "구성", rowSpan: 2 }, { text: "성명" }], [{ text: "소속" }]],
    };
    const r = odtToContent(
      zipContent(
        wrap(
          `<text:p><text:bookmark-start text:name="${BODY}"/>  다. 위원</text:p>` +
            `<text:p><text:s text:c="4"/>${boxed} </text:p>` +
            `<text:p>앞${boxed}뒤</text:p>` +
            `<text:p>끝<text:bookmark-end text:name="${BODY}"/>${boxed}</text:p>`,
        ),
      ),
    );
    expect(r.body).toEqual([p("  다. 위원"), table, p("앞"), table, p("뒤"), p("끝")]);
  });

  it("splits paragraphs at line breaks, trims, and normalizes characters", () => {
    const r = odtToContent(
      zipContent(
        wrap(
          `<text:p><text:bookmark-start text:name="${BODY}"/>가​나<text:line-break/>  다  라﻿  </text:p><text:p>   </text:p><text:h>제목\r\n줄</text:h><text:p>끝<text:bookmark-end text:name="${BODY}"/></text:p>`,
        ),
      ),
    );
    expect(r.body).toEqual([p("가나"), p("  다  라"), p("제목\n줄"), p("끝")]);
    expect(r.docNumber).toBeNull();
  });

  it("throws odt-no-body without both bookmarks", () => {
    expect(() => odtToContent(zipContent(wrap("<text:p>글</text:p>")))).toThrow("odt-no-body");
    expect(() =>
      odtToContent(
        zipContent(wrap(`<text:p><text:bookmark-start text:name="${BODY}"/>글</text:p>`)),
      ),
    ).toThrow("odt-no-body");
  });

  it("throws odt-unreadable for non-zip, missing content.xml, and broken XML", () => {
    expect(() => odtToContent(new Uint8Array([1, 2, 3]))).toThrow("odt-unreadable");
    expect(() => odtToContent(zipSync({ mimetype: strToU8("x") }))).toThrow("odt-unreadable");
    expect(() => odtToContent(zipContent("<a><b></a>"))).toThrow("odt-unreadable");
  });
});

describe("docNumberFromFileName", () => {
  it("reads the document number from a 본문 file name only", () => {
    expect(docNumberFromFileName("(가상고등학교-10001 (본문)) 2025학년도 운영 계획.odt")).toBe(
      "가상고등학교-10001",
    );
    expect(
      docNumberFromFileName("(가상고등학교-10001 (정보)) 2025학년도 운영 계획.hox"),
    ).toBeNull();
  });
});

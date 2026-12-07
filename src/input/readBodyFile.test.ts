// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildOdt } from "../../fixtures/lib/odt";
import type { Block } from "../core/types";
import { isBodyFileName, readBodyFile } from "./readBodyFile";

const p = (text: string): Block => ({ type: "p", text });
const fileOf = (bytes: Uint8Array | string, name: string): File =>
  new File([bytes as BlobPart], name);

describe("readBodyFile", () => {
  it("recognizes .odt names case-insensitively", () => {
    expect(isBodyFileName("a.odt")).toBe(true);
    expect(isBodyFileName("a.ODT")).toBe(true);
    expect(isBodyFileName("a.hox")).toBe(false);
  });

  it("rejects other extensions", async () => {
    expect(await readBodyFile(fileOf("x", "a.hox"))).toEqual({
      ok: false,
      message:
        "지원하지 않는 파일 형식입니다. K-에듀파인의 'PC에 저장'으로 받은 본문 파일(.odt)을 선택해 주세요.",
    });
  });

  it("reports unreadable and no-body files", async () => {
    expect(await readBodyFile(fileOf("not a zip", "a.odt"))).toEqual({
      ok: false,
      message: "본문 파일(.odt)을 읽을 수 없습니다. 파일이 손상되지 않았는지 확인해 주세요.",
    });
  });

  it("reports an empty body", async () => {
    expect(
      await readBodyFile(
        fileOf(buildOdt({ title: "t", docNumber: "", body: [] }), "(가상고등학교-9 (본문)) t.ODT"),
      ),
    ).toEqual({ ok: false, message: "파일에서 본문을 찾지 못했습니다." });
  });

  it("falls back to the file name's document number when the field is empty", async () => {
    expect(
      await readBodyFile(
        fileOf(
          buildOdt({ title: "t", docNumber: "", body: [p("가")] }),
          "(가상고등학교-9 (본문)) t.odt",
        ),
      ),
    ).toEqual({ ok: true, body: [p("가")], docNumber: "가상고등학교-9" });
  });

  it("prefers the field's document number", async () => {
    expect(
      await readBodyFile(
        fileOf(
          buildOdt({ title: "t", docNumber: "가상고등학교-7", body: [p("가")] }),
          "(가상고등학교-9 (본문)) t.odt",
        ),
      ),
    ).toEqual({ ok: true, body: [p("가")], docNumber: "가상고등학교-7" });
  });
});

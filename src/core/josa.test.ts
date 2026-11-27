import { describe, expect, it } from "vitest";
import { fixJosa, leadingJosa } from "./josa";

describe("fixJosa", () => {
  it("fixes 을/를", () => {
    expect(fixJosa("코딩 캠프", "을 다음과")).toBe("를 다음과");
    expect(fixJosa("진로 특강", "를 운영")).toBe("을 운영");
  });
  it("fixes 은/는, 이/가, 와/과", () => {
    expect(fixJosa("캠프", "은 열린다")).toBe("는 열린다");
    expect(fixJosa("특강", "는 열린다")).toBe("은 열린다");
    expect(fixJosa("캠프", "이 열린다")).toBe("가 열린다");
    expect(fixJosa("특강", "가 열린다")).toBe("이 열린다");
    expect(fixJosa("캠프", "과 함께")).toBe("와 함께");
    expect(fixJosa("특강", "와 함께")).toBe("과 함께");
  });
  it("fixes 으로/로 with the ㄹ final rule", () => {
    expect(fixJosa("서울", "으로 이동")).toBe("로 이동");
    expect(fixJosa("강당", "로 이동")).toBe("으로 이동");
    expect(fixJosa("교실", "로 이동")).toBe("로 이동");
    expect(fixJosa("운동장", "으로.")).toBe("으로.");
    expect(fixJosa("캠프", "으로 이동")).toBe("로 이동");
  });
  it("accepts end of string and .,) after the particle", () => {
    expect(fixJosa("캠프", "을")).toBe("를");
    expect(fixJosa("캠프", "을.")).toBe("를.");
    expect(fixJosa("캠프", "을,")).toBe("를,");
    expect(fixJosa("캠프", "을)")).toBe("를)");
  });
  it("leaves text alone when it is not a standalone particle", () => {
    expect(fixJosa("캠프", "이다")).toBe("이다");
    expect(fixJosa("캠프", "을다")).toBe("을다");
    expect(fixJosa("캠프", " 을 ")).toBe(" 을 ");
  });
  it("leaves text alone when the replacement does not end in Hangul", () => {
    expect(fixJosa("2026", "을 다음과")).toBe("을 다음과");
    expect(fixJosa("[확인 필요]", "을 ")).toBe("을 ");
    expect(fixJosa("", "을 ")).toBe("을 ");
  });
});

describe("leadingJosa", () => {
  it("returns the leading particle only when a boundary follows it", () => {
    expect(leadingJosa("으로 진행")).toBe("으로");
    expect(leadingJosa("가 구역")).toBe("가");
    expect(leadingJosa("가정")).toBe("");
    expect(leadingJosa("")).toBe("");
  });
});

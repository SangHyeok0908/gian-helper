// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Highlight } from "./Highlight";

afterEach(cleanup);

it("auto 범위는 highlight-auto로 그려지고 auto 클래스를 가진다", () => {
  render(<Highlight kind="auto">코딩 캠프</Highlight>);
  const el = screen.getByTestId("highlight-auto");
  expect(el.textContent).toBe("코딩 캠프");
  expect(el.className).toMatch(/auto/);
});

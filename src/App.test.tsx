// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { App } from "./App";

test("제목을 보여 준다", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "기안 작성 도우미" })).toBeInTheDocument();
});

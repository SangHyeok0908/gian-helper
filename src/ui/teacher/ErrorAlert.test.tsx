// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { DataFileError } from "../../core/dataFile";
import { ErrorAlert } from "./ErrorAlert";

const error = (message: string, path = ""): DataFileError => ({
  code: "invalid-shape",
  path,
  message,
});

afterEach(cleanup);

test("같은 문장은 한 번만 보여 준다", () => {
  render(
    <ErrorAlert
      errors={Array.from({ length: 30 }, (_, i) =>
        error("데이터 파일의 형식이 올바르지 않습니다.", `documents[${i}]`),
      )}
    />,
  );
  const items = within(screen.getByRole("alert")).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual(["데이터 파일의 형식이 올바르지 않습니다."]);
});

test("서로 다른 문장은 5개까지 보여 주고 나머지는 '외 n건'으로 줄인다", () => {
  const errors = [...Array.from({ length: 8 }, (_, i) => error(`문장 ${i + 1}`)), error("문장 1")];
  render(<ErrorAlert errors={errors} />);
  const alert = screen.getByRole("alert");
  expect(
    within(alert)
      .getAllByRole("listitem")
      .map((li) => li.textContent),
  ).toEqual(["문장 1", "문장 2", "문장 3", "문장 4", "문장 5", "외 3건"]);
});

test("5개 이하이면 '외 n건'을 붙이지 않는다", () => {
  render(<ErrorAlert errors={[error("가"), error("나")]} />);
  expect(screen.queryByText(/^외 \d+건$/)).not.toBeInTheDocument();
});

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GENERATOR } from "../../config";
import type { Capability } from "../../ml/capability";
import { GeneratorCard } from "./GeneratorCard";
import { GeneratorOffer } from "./GeneratorOffer";
import type { GeneratorView } from "./useGenerator";

// The write-screen offer exists only when auto-replace is on by default (I5); these offer tests run with it on.
const flags = vi.hoisted(() => ({ defaultOn: true }));
vi.mock("../../config", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../config")>();
  return {
    ...real,
    GENERATOR: {
      ...real.GENERATOR,
      get defaultOn() {
        return flags.defaultOn;
      },
    },
  };
});

afterEach(() => {
  cleanup();
  flags.defaultOn = true;
});

function view(
  over: Partial<GeneratorView> = {},
  status: Capability["status"] | null = "ready",
  modelId = "Qwen3.5-2B-q4f16_1-MLC",
): GeneratorView {
  return {
    capability: status === null ? null : { status, modelId, checkedAt: "" },
    engine: { status: "idle", progress: 0, text: "" },
    autoReplace: false,
    offerPending: false,
    client: null,
    recheck: vi.fn(),
    download: vi.fn(),
    setAutoReplace: vi.fn(),
    dismissOffer: vi.fn(),
    ...over,
  };
}

test("제목은 초안 자동 교체", () => {
  render(<GeneratorCard generator={view()} />);
  expect(screen.getByRole("heading", { name: "초안 자동 교체" })).toBeInTheDocument();
});

test("검사 중", () => {
  render(<GeneratorCard generator={view({}, null)} />);
  expect(screen.getByText("PC 사양을 확인하는 중입니다")).toBeInTheDocument();
});

test("사용할 수 없으면 안내와 사양 다시 검사", async () => {
  const g = view({}, "unavailable");
  render(<GeneratorCard generator={g} />);
  expect(
    screen.getByText(
      "이 PC에서는 자동 교체를 사용할 수 없습니다. 치환 초안과 senGPT용 프롬프트는 그대로 사용할 수 있습니다.",
    ),
  ).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "사양 다시 검사" }));
  expect(g.recheck).toHaveBeenCalled();
});

test("내려받기 전에는 크기를 안내하고 모델 내려받기", async () => {
  const g = view({}, "not-downloaded");
  render(<GeneratorCard generator={g} />);
  expect(
    screen.getByText(
      "초안 보조 모델(약 1,090MB)을 내려받으면, 초안을 만든 뒤에 과거 주제가 남은 표현을 이 PC에서 자동으로 바꿉니다.",
    ),
  ).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "모델 내려받기" }));
  expect(g.download).toHaveBeenCalled();
});

test("모델 id를 모르면 기본 모델의 크기를 쓴다", () => {
  render(<GeneratorCard generator={view({}, "not-downloaded", "")} />);
  const size = GENERATOR.downloadMB[GENERATOR.modelId].toLocaleString("ko-KR");
  expect(screen.getByText(new RegExp(`약 ${size}MB`))).toBeInTheDocument();
});

test("내려받는 중에는 진행률", () => {
  render(
    <GeneratorCard
      generator={view(
        { engine: { status: "loading", progress: 0.426, text: "" } },
        "not-downloaded",
      )}
    />,
  );
  expect(screen.getByText("초안 보조 모델 내려받는 중 43%")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "모델 내려받기" })).not.toBeInTheDocument();
});

test("불러오기에 실패하면 다시 시도로 download", async () => {
  const g = view({ engine: { status: "failed", progress: 0, text: "" } }, "ready");
  render(<GeneratorCard generator={g} />);
  expect(screen.getByText("초안 보조 모델을 불러오지 못했습니다")).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "다시 시도" }));
  expect(g.download).toHaveBeenCalled();
});

test("준비됨: 확인란이 autoReplace를 따르고 누르면 반대로 설정", async () => {
  const g = view({ autoReplace: true }, "ready");
  render(<GeneratorCard generator={g} />);
  expect(screen.getByText("초안 보조 모델 준비됨")).toBeInTheDocument();
  const box = screen.getByRole("checkbox", { name: "초안을 만든 뒤 자동 교체 실행" });
  expect(box).toBeChecked();
  expect(screen.queryByText(/느릴 수 있어/)).not.toBeInTheDocument();
  await userEvent.setup().click(box);
  expect(g.setAutoReplace).toHaveBeenCalledWith(false);
});

test("slow에는 느릴 수 있다는 안내가 덧붙는다", async () => {
  const g = view({}, "slow");
  render(<GeneratorCard generator={g} />);
  expect(screen.getByText("초안 보조 모델 준비됨")).toBeInTheDocument();
  expect(
    screen.getByText("이 PC에서는 자동 교체가 느릴 수 있어 기본으로 꺼 두었습니다."),
  ).toBeInTheDocument();
  const box = screen.getByRole("checkbox", { name: "초안을 만든 뒤 자동 교체 실행" });
  expect(box).not.toBeChecked();
  await userEvent.setup().click(box);
  expect(g.setAutoReplace).toHaveBeenCalledWith(true);
});

test("제안은 offerPending일 때만 나온다", () => {
  const { container } = render(
    <GeneratorOffer generator={view({ offerPending: false }, "not-downloaded")} />,
  );
  expect(container).toBeEmptyDOMElement();
});

test("제안의 내려받기는 download와 dismissOffer, 나중에는 dismissOffer만", async () => {
  const g = view({ offerPending: true }, "not-downloaded");
  render(<GeneratorOffer generator={g} />);
  expect(screen.getByText("이 PC에서 초안 보조 모델을 사용할 수 있습니다")).toBeInTheDocument();
  expect(
    screen.getByText(
      "모델(약 1,090MB)을 내려받으면 초안을 만든 뒤에 과거 주제가 남은 표현을 자동으로 바꿉니다. 내려받기는 처음 한 번만 필요하며, 설정 화면에서 나중에 내려받을 수도 있습니다.",
    ),
  ).toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "나중에" }));
  expect(g.dismissOffer).toHaveBeenCalledTimes(1);
  expect(g.download).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "내려받기" }));
  expect(g.download).toHaveBeenCalledTimes(1);
  expect(g.dismissOffer).toHaveBeenCalledTimes(2);
});

test("자동 교체 기본값이 꺼짐이면 제안하지 않는다", () => {
  flags.defaultOn = false;
  const { container } = render(
    <GeneratorOffer generator={view({ offerPending: true }, "not-downloaded")} />,
  );
  expect(container).toBeEmptyDOMElement();
});

test.each(["loading", "ready"] as const)("엔진이 %s이면 제안하지 않는다", (status) => {
  const { container } = render(
    <GeneratorOffer
      generator={view(
        { offerPending: true, engine: { status, progress: 0.5, text: "" } },
        "not-downloaded",
      )}
    />,
  );
  expect(container).toBeEmptyDOMElement();
});

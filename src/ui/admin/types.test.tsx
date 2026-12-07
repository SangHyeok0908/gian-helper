// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { documents } from "../../../fixtures/authoring/index";
import { App } from "../../App";
import type { WorkDoc } from "../../core/admin/types";
import type { DocType } from "../../core/types";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import { loadAdmin, putDoc, putDocTypes } from "../../storage/adminDb";

function fakeEmbedder(): EmbedderClient {
  const state: EmbedderState = { status: "idle", loaded: 0, total: 0 };
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    load: vi.fn(),
    embedQuery: vi.fn(),
    embedPassages: vi.fn(),
  };
}

const emptyType = (id: string, name: string): DocType => ({
  id,
  name,
  template: { title: "", body: [], fields: [] },
});
function reviewedDoc(id: string, typeId: string): WorkDoc {
  const d = documents.find((x) => x.id === "d-0001")!;
  return {
    ...d,
    id,
    typeId,
    origin: "imported",
    masks: d.masks ?? [],
    dismissed: [],
    piiCleared: [],
    reviewed: true,
  };
}
const section = (name: string) =>
  within(screen.getByRole("heading", { name }).closest("section") as HTMLElement);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open(hash: string) {
  window.location.hash = hash;
  const user = userEvent.setup();
  render(<App embedder={fakeEmbedder()} />);
  await screen.findByRole("link", { name: "기본 서식" });
  return user;
}

test("유형을 추가하면 type-01 편집 링크가 생기고, 빈 이름은 막고, 다음 번호는 비어 있는 가장 작은 수", async () => {
  await putDocTypes([emptyType("type-02", "기존 유형")]);
  const user = await open("#/admin/types");
  await user.click(await screen.findByRole("button", { name: "유형 추가" }));
  expect(screen.getByRole("alert")).toHaveTextContent("유형 이름을 입력해 주세요.");

  await user.type(screen.getByLabelText("유형 이름"), "운영 계획");
  await user.click(screen.getByRole("button", { name: "유형 추가" }));
  await screen.findByText("유형을 추가했습니다.");
  const links = screen.getAllByRole("link", { name: "편집" });
  expect(links.map((l) => l.getAttribute("href"))).toEqual([
    "#/admin/types/type-02",
    "#/admin/types/type-01",
  ]);
  expect((await loadAdmin()).docTypes.map((t) => [t.id, t.name])).toEqual([
    ["type-02", "기존 유형"],
    ["type-01", "운영 계획"],
  ]);
});

test("이 유형을 쓰는 기안이 있으면 삭제가 막히고, 없으면 지워짐", async () => {
  await putDocTypes([emptyType("type-01", "운영 계획"), emptyType("type-02", "빈 유형")]);
  await putDoc(reviewedDoc("d-0001", "type-01"));
  const user = await open("#/admin/types");
  const deletes = await screen.findAllByRole("button", { name: "삭제" });
  expect(deletes[0]).toBeDisabled();
  expect(screen.getByText("이 유형을 사용하는 기안이 1건 있습니다.")).toBeInTheDocument();
  expect(screen.getByText("사용하는 기안 1건")).toBeInTheDocument();
  await user.click(deletes[1]);
  await vi.waitFor(async () =>
    expect((await loadAdmin()).docTypes.map((t) => t.id)).toEqual(["type-01"]),
  );
});

test("검수한 기안을 가져와 저장하면 자리 표시 값으로 바뀐 서식이 저장됨", async () => {
  await putDocTypes([emptyType("type-01", "운영 계획")]);
  await putDoc({ ...reviewedDoc("d-0002", "other"), title: "다른 유형의 기안" });
  await putDoc(reviewedDoc("d-0001", "type-01"));
  const user = await open("#/admin/types/type-01");
  const select = await screen.findByLabelText("검수한 기안에서 가져오기");
  // 이 유형으로 검수한 기안이 먼저
  expect(
    within(select)
      .getAllByRole("option")
      .map((o) => o.textContent),
  ).toEqual(["2025학년도 2학기 AI 해커톤 운영 계획", "다른 유형의 기안"]);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(screen.getByRole("button", { name: "가져오기" }));
  expect(confirm).not.toHaveBeenCalled(); // 비어 있는 서식은 묻지 않는다
  expect(document.querySelector('[data-unit="title"]')).toHaveTextContent(
    "0000학년도 2학기 ○○ 행사 운영 계획",
  );
  expect(
    [...document.querySelectorAll("[data-unit]")].map((e) => e.textContent).join(""),
  ).not.toContain("AI 해커톤");

  await user.click(screen.getByRole("button", { name: "저장" }));
  expect(await screen.findByText("서식을 저장했습니다.")).toBeInTheDocument();
  const t = (await loadAdmin()).docTypes[0];
  expect(t.template.title).toBe("0000학년도 2학기 ○○ 행사 운영 계획");
  expect(t.template.fields.length).toBeGreaterThan(0);

  // 내용이 있는 서식을 다시 가져오려면 묻고, 아니라고 하면 그대로 둔다
  confirm.mockReturnValue(false);
  await user.click(screen.getByRole("button", { name: "가져오기" }));
  expect(confirm).toHaveBeenCalledWith("지금 서식을 지우고 선택한 기안으로 바꿉니다. 계속할까요?");
});

test("검수한 기안이 없으면 안내하고, 없는 유형 주소는 찾을 수 없다고 알림", async () => {
  await putDocTypes([emptyType("type-01", "운영 계획")]);
  await open("#/admin/types/type-01");
  expect(
    await screen.findByText("검수를 마친 기안이 있어야 서식을 만들 수 있습니다."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "가져오기" })).not.toBeInTheDocument();
  cleanup();
  await open("#/admin/types/nope");
  expect(await screen.findByText("기본 서식을 찾을 수 없습니다.")).toBeInTheDocument();
});

test("글자 고치기는 그 단위의 강조 항목을 지우고 안내를 보이며, 빈 이름은 저장되지 않음", async () => {
  await putDocTypes([emptyType("type-01", "운영 계획")]);
  await putDoc(reviewedDoc("d-0001", "type-01"));
  const user = await open("#/admin/types/type-01");
  await user.click(await screen.findByRole("button", { name: "가져오기" }));
  const unitEl = (key: string) => document.querySelector(`[data-unit="${key}"]`) as HTMLElement;
  expect(unitEl("b0").querySelector('[title="학년도"]')).not.toBeNull();

  const units = section("글자 고치기 목록");
  const row = units.getByText("본문 1번째 줄").closest("li") as HTMLElement;
  await user.click(within(row).getByRole("button", { name: "글자 고치기" }));
  expect(
    within(row).getByText("이 부분의 강조 항목이 지워집니다. 필요하면 다시 지정해 주세요."),
  ).toBeInTheDocument();
  const box = within(row).getByLabelText("본문 1번째 줄 글자");
  await user.clear(box);
  await user.type(box, "1. 관련: 학교교육계획");
  await user.click(within(row).getByRole("button", { name: "적용" }));
  expect(unitEl("b0")).toHaveTextContent("1. 관련: 학교교육계획");
  expect(unitEl("b0").querySelector('[title="학년도"]')).toBeNull();
  expect(unitEl("title").querySelector('[title="학년도"]')).not.toBeNull(); // 제목의 위치는 그대로

  // 강조 위치가 없는 단위는 안내가 없다
  const row2 = units.getByText("본문 5번째 줄").closest("li") as HTMLElement;
  await user.click(within(row2).getByRole("button", { name: "글자 고치기" }));
  expect(within(row2).queryByText(/강조 항목이 지워집니다/)).not.toBeInTheDocument();
  await user.click(within(row2).getByRole("button", { name: "취소" }));

  await user.clear(screen.getByLabelText("유형 이름"));
  await user.click(screen.getByRole("button", { name: "저장" }));
  expect(screen.getByRole("alert")).toHaveTextContent("유형 이름을 입력해 주세요.");
  expect((await loadAdmin()).docTypes[0].template.title).toBe("");
});

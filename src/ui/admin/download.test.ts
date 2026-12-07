// @vitest-environment jsdom
import { downloadText } from "./download";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("링크를 문서에 붙인 채로 누르고, 뗀 뒤 다음 차례에 주소를 해제함", async () => {
  vi.useFakeTimers();
  const create = vi.fn(() => "blob:test");
  const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  const seen: { connected: boolean; href: string; download: string }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    seen.push({
      connected: this.isConnected,
      href: this.getAttribute("href") ?? "",
      download: this.download,
    });
  });

  downloadText("gian-data-2026-11.json", "{}\n");

  expect(seen).toEqual([
    { connected: true, href: "blob:test", download: "gian-data-2026-11.json" },
  ]);
  expect(document.querySelector("a")).toBeNull(); // 누른 뒤에는 떼어 낸다
  expect(revoke).not.toHaveBeenCalled(); // 같은 차례에 해제하면 내려받기가 취소되는 브라우저가 있다
  await vi.runAllTimersAsync();
  expect(revoke).toHaveBeenCalledWith("blob:test");
});

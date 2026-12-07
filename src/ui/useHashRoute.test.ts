import { parseRoute } from "./useHashRoute";

test("선생님 화면의 경로", () => {
  expect(parseRoute("")).toEqual({ screen: "write" });
  expect(parseRoute("#/")).toEqual({ screen: "write" });
  expect(parseRoute("#/zzz")).toEqual({ screen: "write" });
  expect(parseRoute("#/settings")).toEqual({ screen: "settings" });
});

test("관리자 화면의 경로", () => {
  expect(parseRoute("#/admin")).toEqual({ screen: "admin", page: "list" });
  expect(parseRoute("#/admin/")).toEqual({ screen: "admin", page: "list" });
  expect(parseRoute("#/admin/settings")).toEqual({ screen: "admin", page: "settings" });
  expect(parseRoute("#/admin/types")).toEqual({ screen: "admin", page: "types" });
  expect(parseRoute("#/admin/types/type-01")).toEqual({
    screen: "admin",
    page: "type",
    id: "type-01",
  });
  expect(parseRoute("#/admin/doc/d-0001")).toEqual({ screen: "admin", page: "doc", id: "d-0001" });
  expect(parseRoute("#/admin/export")).toEqual({ screen: "admin", page: "export" });
});

test("id는 decodeURIComponent로 읽고, 모르는 관리자 경로는 목록", () => {
  expect(parseRoute(`#/admin/doc/${encodeURIComponent("가 b/c")}`)).toEqual({
    screen: "admin",
    page: "doc",
    id: "가 b/c",
  });
  expect(parseRoute("#/admin/zzz")).toEqual({ screen: "admin", page: "list" });
  expect(parseRoute("#/admin/doc/")).toEqual({ screen: "admin", page: "list" });
  expect(parseRoute("#/admin/doc/%E0%A4%A")).toEqual({ screen: "admin", page: "list" });
  expect(parseRoute("#/admin/doc/a/b")).toEqual({ screen: "admin", page: "list" });
  expect(parseRoute("#/administrator")).toEqual({ screen: "write" });
});

test("#/eval은 품질 측정 화면", () => {
  expect(parseRoute("#/eval")).toEqual({ screen: "eval" });
});

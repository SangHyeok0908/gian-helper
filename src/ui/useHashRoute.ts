import { useMemo, useSyncExternalStore } from "react";

export type AdminPage =
  | { page: "list" }
  | { page: "settings" }
  | { page: "types" }
  | { page: "type"; id: string }
  | { page: "doc"; id: string }
  | { page: "export" };
export type Route =
  | { screen: "write" }
  | { screen: "settings" }
  | { screen: "eval" }
  | ({ screen: "admin" } & AdminPage);

function decodeId(raw: string): string | null {
  if (raw === "" || raw.includes("/")) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function adminPage(rest: string): AdminPage {
  if (rest === "settings") return { page: "settings" };
  if (rest === "types") return { page: "types" };
  if (rest === "export") return { page: "export" };
  const m = /^(types|doc)\/(.*)$/.exec(rest);
  const id = m ? decodeId(m[2]) : null;
  if (m && id !== null) return m[1] === "doc" ? { page: "doc", id } : { page: "type", id };
  return { page: "list" };
}

/** 모르는 #/admin/… 경로는 목록, 그 밖의 모르는 경로는 작성 화면이다. */
export function parseRoute(hash: string): Route {
  if (hash === "#/settings") return { screen: "settings" };
  if (hash === "#/eval") return { screen: "eval" };
  const m = /^#\/admin(?:\/(.*))?$/.exec(hash);
  if (m) return { screen: "admin", ...adminPage(m[1] ?? "") };
  return { screen: "write" };
}

function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}

// The store returns the hash string (stable between renders); the parsed route is memoized on it.
export function useHashRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return useMemo(() => parseRoute(hash), [hash]);
}

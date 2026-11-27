import { useSyncExternalStore } from "react";

function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}

export function useHashRoute(): "write" | "settings" {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return hash === "#/settings" ? "settings" : "write";
}

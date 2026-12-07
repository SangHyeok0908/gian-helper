import { useSyncExternalStore } from "react";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";

export function useEmbedderState(embedder: EmbedderClient): EmbedderState {
  return useSyncExternalStore(
    (fn) => embedder.subscribe(fn),
    () => embedder.getState(),
  );
}

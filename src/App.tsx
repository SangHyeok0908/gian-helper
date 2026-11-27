import { useEffect } from "react";
import type { EmbedderClient } from "./ml/embedderClient";
import { useHashRoute } from "./ui/useHashRoute";
import { ErrorAlert } from "./ui/teacher/ErrorAlert";
import { SettingsScreen } from "./ui/teacher/SettingsScreen";
import { SetupScreen } from "./ui/teacher/SetupScreen";
import { STORAGE_ERROR, useDataFile } from "./ui/teacher/useDataFile";
import { TopBar } from "./ui/teacher/TopBar";
import { WriteScreen } from "./ui/teacher/WriteScreen";

export function App({ embedder }: { embedder: EmbedderClient }) {
  const route = useHashRoute();
  const { state, data, errors, importFile } = useDataFile();
  const vectorsUsable = data?.vectorsUsable ?? false;

  useEffect(() => {
    if (state === "ready" && vectorsUsable && embedder.getState().status === "idle") embedder.load();
  }, [state, vectorsUsable, embedder]);

  if (state === "storage-error") return <p role="alert" style={{ padding: 32 }}>{STORAGE_ERROR}</p>;
  if (state === "loading") return null;
  if (state === "empty" || !data) return <SetupScreen errors={errors} onPick={importFile} />;
  return (
    <>
      <TopBar data={data} onReplace={importFile} />
      {errors.length > 0 && <div style={{ padding: "16px 32px 0" }}><ErrorAlert errors={errors} /></div>}
      {/* The write screen stays mounted (hidden from everyone, assistive technology included) so a visit to
          Settings keeps the session; a newly loaded data file starts a fresh session. */}
      <div hidden={route === "settings"}>
        <WriteScreen key={data.loaded.meta.loadedAt} data={data} embedder={embedder} />
      </div>
      {route === "settings" && <SettingsScreen data={data} embedder={embedder} onReplace={importFile} />}
    </>
  );
}

import { lazy, Suspense, useEffect } from "react";
import type { EmbedderClient } from "./ml/embedderClient";
import type { GeneratorClient } from "./ml/generatorClient";
import { useGenerator } from "./ui/teacher/useGenerator";
import { AdminApp } from "./ui/admin/AdminApp";
import { useHashRoute } from "./ui/useHashRoute";
import { ErrorAlert } from "./ui/teacher/ErrorAlert";
import { SettingsScreen } from "./ui/teacher/SettingsScreen";
import { SetupScreen } from "./ui/teacher/SetupScreen";
import { STORAGE_ERROR, useDataFile } from "./ui/teacher/useDataFile";
import { TopBar } from "./ui/teacher/TopBar";
import { WriteScreen } from "./ui/teacher/WriteScreen";

// The evaluation screen is a developer tool: its own chunk, linked from nowhere.
const EvalApp = lazy(() => import("./ui/eval/EvalApp").then((m) => ({ default: m.EvalApp })));

export function App({
  embedder,
  generator,
}: {
  embedder: EmbedderClient;
  generator?: GeneratorClient;
}) {
  const route = useHashRoute();
  if (route.screen === "admin") return <AdminApp page={route} embedder={embedder} />;
  if (route.screen === "eval")
    return (
      <Suspense fallback={null}>
        <EvalApp />
      </Suspense>
    );
  return (
    <TeacherApp
      embedder={embedder}
      generator={generator ?? null}
      settings={route.screen === "settings"}
    />
  );
}

// The teacher database is opened only here, so the admin screen never touches it.
function TeacherApp({
  embedder,
  generator,
  settings,
}: {
  embedder: EmbedderClient;
  generator: GeneratorClient | null;
  settings: boolean;
}) {
  const generatorView = useGenerator(generator);
  const { state, data, errors, importFile } = useDataFile();
  const vectorsUsable = data?.vectorsUsable ?? false;

  useEffect(() => {
    if (state === "ready" && vectorsUsable && embedder.getState().status === "idle")
      embedder.load();
  }, [state, vectorsUsable, embedder]);

  if (state === "storage-error")
    return (
      <p role="alert" style={{ padding: 32 }}>
        {STORAGE_ERROR}
      </p>
    );
  if (state === "loading") return null;
  if (state === "empty" || !data) return <SetupScreen errors={errors} onPick={importFile} />;
  return (
    <>
      <TopBar data={data} onReplace={importFile} />
      {errors.length > 0 && (
        <div style={{ padding: "16px 32px 0" }}>
          <ErrorAlert errors={errors} />
        </div>
      )}
      {/* The write screen stays mounted (hidden from everyone, assistive technology included) so a visit to
          Settings keeps the session; a newly loaded data file starts a fresh session. */}
      <div hidden={settings}>
        <WriteScreen
          key={data.loaded.meta.loadedAt}
          data={data}
          embedder={embedder}
          generator={generatorView}
        />
      </div>
      {settings && (
        <SettingsScreen
          data={data}
          embedder={embedder}
          generator={generatorView}
          onReplace={importFile}
        />
      )}
    </>
  );
}

import type { EmbedderClient } from "../../ml/embedderClient";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import type { AdminPage } from "../useHashRoute";
import { AdminSettingsScreen } from "./AdminSettingsScreen";
import { AdminNav } from "./AdminNav";
import { downloadText, type Download } from "./download";
import { ListScreen } from "./ListScreen";
import { AdminContext, useAdminStore } from "./useAdminStore";
import styles from "./AdminApp.module.css";

// Headings of the pages that later tasks fill in; the routes already resolve to them.
const PLACEHOLDERS: Record<Exclude<AdminPage["page"], "list" | "settings">, string> = {
  types: "기본 서식", type: "기본 서식", doc: "검수", export: "내보내기",
};

export function AdminApp({ page, embedder, download = downloadText }: { page: AdminPage; embedder: EmbedderClient; download?: Download }) {
  const store = useAdminStore();
  void embedder; void download; // used by the export screen (Task 14)
  return (
    <AdminContext.Provider value={store}>
      <header className={styles.bar}>
        <h1 className={styles.title}>변환·검수</h1>
        <AdminNav page={page.page} />
      </header>
      <main className={styles.main}>
        {store.status === "storage-error" && <p role="alert" className={styles.error}>{STORAGE_ERROR}</p>}
        {store.status === "ready" && (page.page === "list" ? <ListScreen /> : page.page === "settings" ? <AdminSettingsScreen /> : <h2 className={styles.heading}>{PLACEHOLDERS[page.page]}</h2>)}
      </main>
    </AdminContext.Provider>
  );
}

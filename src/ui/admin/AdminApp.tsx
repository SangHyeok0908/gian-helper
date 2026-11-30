import type { EmbedderClient } from "../../ml/embedderClient";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import type { AdminPage } from "../useHashRoute";
import { AdminSettingsScreen } from "./AdminSettingsScreen";
import { AdminNav } from "./AdminNav";
import { DocReviewScreen } from "./DocReviewScreen";
import { downloadText, type Download } from "./download";
import { ListScreen } from "./ListScreen";
import { TemplateEditor } from "./TemplateEditor";
import { TypesScreen } from "./TypesScreen";
import { AdminContext, useAdminStore } from "./useAdminStore";
import styles from "./AdminApp.module.css";

// Headings of the pages that later tasks fill in; the routes already resolve to them.
const PLACEHOLDERS: Record<Exclude<AdminPage["page"], "list" | "settings" | "doc" | "types" | "type">, string> = {
  export: "내보내기",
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
        {store.status === "ready" && <AdminPageView page={page} />}
      </main>
    </AdminContext.Provider>
  );
}

function AdminPageView({ page }: { page: AdminPage }) {
  switch (page.page) {
    case "list": return <ListScreen />;
    case "settings": return <AdminSettingsScreen />;
    case "doc": return <DocReviewScreen id={page.id} />;
    case "types": return <TypesScreen />;
    case "type": return <TemplateEditor id={page.id} />;
    default: return <h2 className={styles.heading}>{PLACEHOLDERS[page.page]}</h2>;
  }
}

import type { EmbedderClient } from "../../ml/embedderClient";
import type { AppData } from "./useDataFile";
import styles from "./WriteScreen.module.css";

// Placeholder: Task 12 fills in the search, source and input cards.
export function WriteScreen(_props: { data: AppData; embedder: EmbedderClient; now?: () => Date }) {
  return <main className={styles.screen} />;
}

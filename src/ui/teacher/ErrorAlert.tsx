import type { DataFileError } from "../../core/dataFile";
import styles from "./ErrorAlert.module.css";

const MAX_SHOWN = 5;

// Many problems in one file share the same sentence; show each sentence once and cap the list.
export function ErrorAlert({ errors }: { errors: DataFileError[] }) {
  if (errors.length === 0) return null;
  const messages = [...new Set(errors.map((e) => e.message))];
  const rest = messages.length - MAX_SHOWN;
  return (
    <div role="alert" className={styles.alert}>
      <ul className={styles.list}>
        {messages.slice(0, MAX_SHOWN).map((m) => <li key={m}>{m}</li>)}
        {rest > 0 && <li>{`외 ${rest}건`}</li>}
      </ul>
    </div>
  );
}

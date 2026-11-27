import type { DataFileError } from "../../core/dataFile";
import styles from "./ErrorAlert.module.css";

export function ErrorAlert({ errors }: { errors: DataFileError[] }) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className={styles.alert}>
      <ul className={styles.list}>
        {errors.map((e, i) => <li key={i}>{e.message}</li>)}
      </ul>
    </div>
  );
}

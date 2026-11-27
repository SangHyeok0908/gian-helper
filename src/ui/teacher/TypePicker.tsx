import type { DocType } from "../../core/types";
import { Button } from "../components/Button";
import styles from "./TypePicker.module.css";

export function TypePicker({ types, onPick }: { types: DocType[]; onPick(typeId: string): void }) {
  return (
    <div className={styles.picker}>
      {types.map((t) => <Button key={t.id} variant="secondary" onClick={() => onPick(t.id)}>{t.name}</Button>)}
    </div>
  );
}

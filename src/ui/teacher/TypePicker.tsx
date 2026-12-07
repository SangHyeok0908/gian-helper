import type { DocType } from "../../core/types";
import { Button } from "../components/Button";
import styles from "./TypePicker.module.css";

export function TypePicker({
  types,
  picked = null,
  onPick,
}: {
  types: DocType[];
  picked?: string | null;
  onPick(typeId: string): void;
}) {
  return (
    <div className={styles.picker}>
      {types.map((t) => (
        <Button
          key={t.id}
          variant={t.id === picked ? "primary" : "secondary"}
          aria-pressed={t.id === picked}
          onClick={() => onPick(t.id)}
        >
          {t.name}
        </Button>
      ))}
    </div>
  );
}

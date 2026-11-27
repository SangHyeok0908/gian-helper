import { useRef } from "react";
import { Button, type ButtonProps } from "../components/Button";
import styles from "./FilePickButton.module.css";

export interface FilePickButtonProps { label: string; onPick: (file: File) => void; variant?: ButtonProps["variant"] }

// A button that opens the file dialog of a visually hidden input; the input stays reachable by its label.
export function FilePickButton({ label, onPick, variant = "ghost" }: FilePickButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} onClick={() => input.current?.click()}>{label}</Button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label={`${label} 입력`}
        className={styles.hidden}
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </>
  );
}

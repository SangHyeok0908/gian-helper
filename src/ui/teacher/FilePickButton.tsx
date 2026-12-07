import { useRef } from "react";
import { Button, type ButtonProps } from "../components/Button";
import styles from "./FilePickButton.module.css";

export const DATA_FILE_ACCEPT = ".json,application/json";

export interface FilePickButtonProps {
  label: string;
  onPick: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  variant?: ButtonProps["variant"];
  disabled?: boolean;
}

// A button that opens the file dialog of a visually hidden input; the input stays reachable by its label.
export function FilePickButton({
  label,
  onPick,
  accept,
  multiple = false,
  variant = "ghost",
  disabled,
}: FilePickButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} disabled={disabled} onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        aria-label={`${label} 입력`}
        className={styles.hidden}
        tabIndex={-1}
        disabled={disabled}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) onPick(files);
        }}
      />
    </>
  );
}

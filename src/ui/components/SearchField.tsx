import { useId, type KeyboardEvent } from "react";
import styles from "./SearchField.module.css";

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  className?: string;
  label?: string;
}

export function SearchField({
  value,
  onChange,
  onSubmit,
  placeholder,
  className,
  label = "검색어",
}: SearchFieldProps) {
  const id = useId();
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) onSubmit();
  };
  return (
    <div className={[styles.search, className].filter(Boolean).join(" ")}>
      <input
        id={id}
        aria-label={label}
        className={styles.input}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {value !== "" && (
        <button
          type="button"
          className={styles.clear}
          aria-label="지우기"
          onClick={() => onChange("")}
        >
          ×
        </button>
      )}
    </div>
  );
}

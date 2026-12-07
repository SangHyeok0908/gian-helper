import type { KeyboardEvent } from "react";
import styles from "./ResultItem.module.css";

export interface ResultItemProps {
  title: string;
  meta: string;
  similarity?: string;
  selected: boolean;
  onSelect: () => void;
}

export function ResultItem({ title, meta, similarity, selected, onSelect }: ResultItemProps) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect();
    }
  };
  return (
    <div
      role="option"
      tabIndex={0}
      data-testid="result-item"
      aria-selected={selected ? "true" : "false"}
      className={`${styles.item} ${selected ? styles.selected : ""}`}
      onClick={onSelect}
      onKeyDown={onKeyDown}
    >
      <div className={styles.title}>{title}</div>
      <div className={styles.row}>
        <span className={styles.meta}>{meta}</span>
        {similarity && <span className={styles.similarity}>{similarity}</span>}
      </div>
    </div>
  );
}

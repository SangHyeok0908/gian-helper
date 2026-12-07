import type { ReactNode } from "react";
import styles from "./Highlight.module.css";

export function Highlight({
  kind,
  children,
}: {
  kind: "field" | "missing" | "leftover" | "auto";
  children: ReactNode;
}) {
  return (
    <span data-testid={`highlight-${kind}`} className={`${styles.highlight} ${styles[kind]}`}>
      {children}
    </span>
  );
}

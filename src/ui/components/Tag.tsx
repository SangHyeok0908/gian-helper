import type { ReactNode } from "react";
import styles from "./Tag.module.css";

export function Tag({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "success";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={[styles.tag, styles[tone], className].filter(Boolean).join(" ")}>
      {children}
    </span>
  );
}

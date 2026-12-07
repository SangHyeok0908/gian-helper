import type { ReactNode } from "react";
import { StepBadge } from "./StepBadge";
import styles from "./Card.module.css";

export interface CardProps {
  step?: number;
  title: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function Card({ step, title, actions, children, className }: CardProps) {
  return (
    <section className={[styles.card, className].filter(Boolean).join(" ")}>
      <header className={styles.header}>
        <h2 className={styles.title}>
          {step !== undefined && <StepBadge step={step} />}
          <span>{title}</span>
        </h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

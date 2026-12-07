import styles from "./StepBadge.module.css";

export function StepBadge({ step }: { step: number }) {
  return (
    <span className={styles.badge} aria-hidden="true">
      {step}
    </span>
  );
}

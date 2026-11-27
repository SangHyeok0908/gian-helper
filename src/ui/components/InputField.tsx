import { useId } from "react";
import styles from "./InputField.module.css";

export interface InputFieldProps { label: string; value: string; onChange: (value: string) => void; placeholder?: string; hint?: string; className?: string }

export function InputField({ label, value, onChange, placeholder, hint, className }: InputFieldProps) {
  const id = useId();
  return (
    <div className={[styles.field, className].filter(Boolean).join(" ")}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <input id={id} className={styles.input} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className={styles.hint}>{hint}</span>}
    </div>
  );
}

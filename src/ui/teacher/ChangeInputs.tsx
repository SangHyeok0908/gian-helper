import { useState } from "react";
import type { Field } from "../../core/types";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InputField } from "../components/InputField";
import styles from "./ChangeInputs.module.css";

export interface ChangeInputsProps {
  fields: Field[];
  hasBody: boolean;
  hasSelection: boolean;
  /** The fields come from a document type's template, so there is no past value to keep. */
  fromTemplate?: boolean;
  values: Record<string, string>;
  subjectConfirmed: boolean;
  schoolYear: number;
  onValueChange(key: string, value: string): void;
  onConfirmSubject(): void;
  onSchoolYearChange(y: number): void;
  onMakeDraft(): void;
}

export function ChangeInputs({
  fields,
  hasBody,
  hasSelection,
  fromTemplate = false,
  values,
  subjectConfirmed,
  schoolYear,
  onValueChange,
  onConfirmSubject,
  onSchoolYearChange,
  onMakeDraft,
}: ChangeInputsProps) {
  const [editingYear, setEditingYear] = useState(false);
  const [yearDraft, setYearDraft] = useState("");
  const subject = fields.find((f) => f.kind === "subject");
  const inputs = [
    ...(subject ? [subject] : []),
    ...fields.filter((f) => f !== subject && f.fill === "input"),
  ];
  const hasYear = fields.some((f) => f.kind === "schoolYear");
  const enabled = hasSelection && hasBody;

  const yearChip = hasYear && (
    <div className={styles.year}>
      <Button
        variant="ghost"
        onClick={() => {
          setYearDraft(String(schoolYear));
          setEditingYear((e) => !e);
        }}
      >
        {schoolYear}학년도 자동 적용
      </Button>
      {editingYear && (
        <input
          type="number"
          aria-label="학년도"
          className={styles.yearInput}
          value={yearDraft}
          onChange={(e) => {
            setYearDraft(e.target.value);
            if (/^\d{4}$/.test(e.target.value)) onSchoolYearChange(Number(e.target.value));
          }}
        />
      )}
    </div>
  );

  return (
    <Card step={4} title="이번에 바뀌는 내용" actions={yearChip || undefined}>
      <div className={styles.row}>
        <div className={styles.inputs}>
          {inputs.map((f) => {
            const pastSubject = f.kind === "subject" && !fromTemplate;
            const same = pastSubject && !subjectConfirmed && (values[f.key] ?? "") === f.original;
            return (
              <div key={f.key} className={styles.item}>
                <InputField
                  label={f.label}
                  value={values[f.key] ?? ""}
                  disabled={!enabled}
                  onChange={(v) => onValueChange(f.key, v)}
                  placeholder={pastSubject ? undefined : "비워 두면 [확인 필요]로 표시됩니다"}
                  hint={same ? "과거 기안과 같음" : undefined}
                />
                {same && enabled && (
                  <Button variant="secondary" className={styles.confirm} onClick={onConfirmSubject}>
                    그대로 사용
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        <Button disabled={!enabled} onClick={onMakeDraft}>
          초안 만들기
        </Button>
      </div>
    </Card>
  );
}

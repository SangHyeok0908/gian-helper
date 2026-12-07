import { useState } from "react";
import { candidateKey } from "../../core/admin/workDoc";
import type { FieldCandidate } from "../../core/detect/field";
import type { PiiCandidate } from "../../core/detect/pii";
import { Button } from "../components/Button";
import { KIND_LABELS, MASK_LABELS, type EditOutcome } from "./markLabels";
import styles from "./CandidatePanel.module.css";

export interface CandidatePanelProps {
  /** 개인정보 후보. Leave it out to hide the whole 개인정보 part (imported documents, templates). */
  pii?: PiiCandidate[];
  fields: FieldCandidate[];
  /** How many more places hold the subject field's text (subjectSuggestions(doc).length); 0 hides the hint. */
  suggestions: number;
  onMask?(c: PiiCandidate): EditOutcome;
  onMaskAll?(): EditOutcome;
  onConfirm(c: FieldCandidate): EditOutcome;
  onConfirmAll(): EditOutcome;
  onDismiss(c: PiiCandidate | FieldCandidate): void;
  onAddSuggestions(): EditOutcome;
}

export function CandidatePanel({
  pii,
  fields,
  suggestions,
  onMask,
  onMaskAll,
  onConfirm,
  onConfirmAll,
  onDismiss,
  onAddSuggestions,
}: CandidatePanelProps) {
  const [error, setError] = useState<string | null>(null);
  const run = (edit: () => EditOutcome) => setError(edit());
  const dismiss = (c: PiiCandidate | FieldCandidate) => {
    setError(null);
    onDismiss(c);
  };

  return (
    <div className={styles.panel}>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {pii && onMask && onMaskAll && (
        <div className={styles.group}>
          <div className={styles.head}>
            <h3 className={styles.heading}>{`개인정보 후보 ${pii.length}건`}</h3>
            <Button variant="secondary" disabled={pii.length === 0} onClick={() => run(onMaskAll)}>
              개인정보 후보 모두 가리기
            </Button>
          </div>
          {pii.length > 0 && (
            <ul className={styles.list}>
              {pii.map((c) => (
                <li key={candidateKey(c)} className={styles.item}>
                  <span className={styles.text}>{`${MASK_LABELS[c.category]}: ${c.text}`}</span>
                  <Button
                    variant="ghost"
                    className={styles.small}
                    onClick={() => run(() => onMask(c))}
                  >
                    가리기
                  </Button>
                  <Button variant="ghost" className={styles.small} onClick={() => dismiss(c)}>
                    무시
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className={styles.group}>
        <div className={styles.head}>
          <h3 className={styles.heading}>{`강조 항목 후보 ${fields.length}건`}</h3>
          <Button
            variant="secondary"
            disabled={fields.length === 0}
            onClick={() => run(onConfirmAll)}
          >
            강조 항목 후보 모두 확정
          </Button>
        </div>
        {fields.length > 0 && (
          <ul className={styles.list}>
            {fields.map((c) => (
              <li key={candidateKey(c)} className={styles.item}>
                <span
                  className={styles.text}
                >{`${c.label}(${KIND_LABELS[c.kind]}): ${c.text}`}</span>
                <Button
                  variant="ghost"
                  className={styles.small}
                  onClick={() => run(() => onConfirm(c))}
                >
                  확정
                </Button>
                <Button variant="ghost" className={styles.small} onClick={() => dismiss(c)}>
                  무시
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {suggestions > 0 && (
        <div className={styles.suggest}>
          <span>{`같은 표현이 ${suggestions}곳 더 있습니다.`}</span>
          <Button
            variant="secondary"
            className={styles.small}
            onClick={() => run(onAddSuggestions)}
          >
            모두 추가
          </Button>
        </div>
      )}
    </div>
  );
}

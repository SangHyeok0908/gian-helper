import { useState } from "react";
import type { MarkedContent } from "../../core/admin/types";
import type { FieldDef } from "../../core/admin/workDoc";
import type { Field, FieldKind, Loc } from "../../core/types";
import { getUnitText } from "../../core/units";
import { Button } from "../components/Button";
import { KIND_LABELS, MASK_LABELS, locLabel, type EditOutcome } from "./markLabels";
import styles from "./MarkList.module.css";

export interface MarkListProps {
  content: MarkedContent;
  /** false hides the 가린 위치 part (templates have no masks). */
  showMasks: boolean;
  /** true shows masks without 해제 (imported documents). Fields stay editable. */
  locked: boolean;
  onRemoveMask?(index: number): EditOutcome;
  onUpdateField(key: string, patch: Partial<FieldDef>): EditOutcome;
  onRemoveSpan(key: string, index: number): EditOutcome;
}

// 학년도 and 주제 keys carry meaning (updateField keeps the key), so their kind is fixed; the rest switch among these.
const FIXED_KINDS: FieldKind[] = ["schoolYear", "subject"];
const FREE_KINDS: FieldKind[] = ["datetime", "amount", "count", "text"];

function textAt(content: MarkedContent, loc: Loc): string {
  try {
    return getUnitText(content, loc).slice(loc.start, loc.end);
  } catch {
    return "";
  }
}

export function MarkList({
  content,
  showMasks,
  locked,
  onRemoveMask,
  onUpdateField,
  onRemoveSpan,
}: MarkListProps) {
  const [error, setError] = useState<string | null>(null);
  const run = (outcome: EditOutcome) => setError(outcome);
  const masks = showMasks ? content.masks : [];

  if (masks.length === 0 && content.fields.length === 0)
    return <p className={styles.empty}>지정한 항목이 없습니다.</p>;
  return (
    <div className={styles.list}>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {masks.length > 0 && (
        <div className={styles.group}>
          <h3 className={styles.heading}>{`가린 부분 ${masks.length}곳`}</h3>
          <ul className={styles.items}>
            {masks.map((m, i) => (
              <li key={`${locLabel(m)}:${m.start}`} className={styles.item}>
                <span
                  className={styles.text}
                >{`${MASK_LABELS[m.category]}: ${textAt(content, m)}`}</span>
                <span className={styles.where}>{locLabel(m)}</span>
                {!locked && onRemoveMask && (
                  <Button
                    variant="ghost"
                    className={styles.small}
                    onClick={() => run(onRemoveMask(i))}
                  >
                    해제
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {content.fields.length > 0 && (
        <div className={styles.group}>
          <h3 className={styles.heading}>{`강조 항목 ${content.fields.length}개`}</h3>
          {content.fields.map((f) => (
            <FieldRow
              key={`${f.key}:${f.label}`}
              field={f}
              onUpdate={(patch) => run(onUpdateField(f.key, patch))}
              onRemoveSpan={(i) => run(onRemoveSpan(f.key, i))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FieldRow({
  field,
  onUpdate,
  onRemoveSpan,
}: {
  field: Field;
  onUpdate(patch: Partial<FieldDef>): void;
  onRemoveSpan(index: number): void;
}) {
  const [label, setLabel] = useState(field.label);
  const commit = () => {
    if (label.trim() === field.label) return;
    onUpdate({ label });
    setLabel(field.label); // a rejected name goes back; an accepted one re-mounts this row with the new name
  };
  const name = `「${field.original}」 항목`;
  return (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <input
          aria-label={`${name} 이름`}
          className={styles.input}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
        />
        {FIXED_KINDS.includes(field.kind) ? (
          <span className={styles.kind}>{`종류: ${KIND_LABELS[field.kind]}`}</span>
        ) : (
          <select
            aria-label={`${name} 종류`}
            className={styles.select}
            value={field.kind}
            onChange={(e) => onUpdate({ kind: e.target.value as FieldKind })}
          >
            {FREE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
        )}
        {field.kind === "schoolYear" && (
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={field.fill === "auto"}
              onChange={(e) => onUpdate({ fill: e.target.checked ? "auto" : "input" })}
            />
            자동 계산
          </label>
        )}
        <span className={styles.original}>{`원래 값: ${field.original}`}</span>
      </div>
      <ul className={styles.items}>
        {field.spans.map((s, i) => (
          <li key={`${locLabel(s)}:${s.start}`} className={styles.item}>
            <span className={styles.text}>{locLabel(s)}</span>
            <Button variant="ghost" className={styles.small} onClick={() => onRemoveSpan(i)}>
              위치 삭제
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

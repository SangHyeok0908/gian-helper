import { useId, useState, type MouseEvent } from "react";
import { defaultFill, type FieldDef } from "../../core/admin/workDoc";
import type { Field, FieldKind, MaskCategory } from "../../core/types";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import {
  FIELD_KINDS,
  KIND_LABELS,
  MASK_CATEGORIES,
  MASK_LABELS,
  type EditOutcome,
} from "./markLabels";
import type { SelectionResult } from "./selectionLoc";
import styles from "./SelectionToolbar.module.css";

export interface SelectionToolbarProps {
  /** The last body selection (MarkedSourceView reports it on selectionchange). */
  selection: SelectionResult;
  fields: Field[];
  /** false hides the 가림 controls (imported documents, templates). */
  allowMasks: boolean;
  onMask?(category: MaskCategory): EditOutcome;
  onAddField(def: FieldDef): EditOutcome;
  onAddSpan(key: string): EditOutcome;
}

// Pressing a button must not move the page selection away from the body text.
const keepSelection = (e: MouseEvent) => e.preventDefault();

function describe(selection: SelectionResult): string {
  if (selection.ok) return `선택한 글자: 「${selection.text}」`;
  return selection.reason === "multi-unit"
    ? "글자 단위 하나(제목, 문단 하나, 표의 칸 하나) 안에서만 선택할 수 있습니다."
    : "본문에서 글자를 선택해 주세요.";
}

export function SelectionToolbar({
  selection,
  fields,
  allowMasks,
  onMask,
  onAddField,
  onAddSpan,
}: SelectionToolbarProps) {
  const id = useId();
  const [category, setCategory] = useState<MaskCategory>("name");
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<FieldKind>("text");
  const [target, setTarget] = useState("");
  // A rejection stays on screen only while the selection it was about is still the current one.
  const [rejected, setRejected] = useState<{ selection: SelectionResult; message: string } | null>(
    null,
  );
  const error = rejected?.selection === selection ? rejected.message : null;

  const chosen = fields.some((f) => f.key === target) ? target : (fields[0]?.key ?? "");
  const ready = selection.ok;
  const apply = (outcome: EditOutcome, after?: () => void) => {
    setRejected(outcome === null ? null : { selection, message: outcome });
    if (outcome === null) after?.();
  };

  return (
    <div className={styles.toolbar}>
      <p className={styles.selection} aria-live="polite">
        {describe(selection)}
      </p>
      <div className={styles.rows}>
        {allowMasks && onMask && (
          <div className={styles.row}>
            <div className={styles.control}>
              <label htmlFor={`${id}-mask`} className={styles.label}>
                가림 종류
              </label>
              <select
                id={`${id}-mask`}
                className={styles.select}
                value={category}
                onChange={(e) => setCategory(e.target.value as MaskCategory)}
              >
                {MASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {MASK_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="secondary"
              disabled={!ready}
              onMouseDown={keepSelection}
              onClick={() => apply(onMask(category))}
            >
              가리기
            </Button>
          </div>
        )}
        <div className={styles.row}>
          <InputField label="항목 이름" value={label} onChange={setLabel} className={styles.name} />
          <div className={styles.control}>
            <label htmlFor={`${id}-kind`} className={styles.label}>
              항목 종류
            </label>
            <select
              id={`${id}-kind`}
              className={styles.select}
              value={kind}
              onChange={(e) => setKind(e.target.value as FieldKind)}
            >
              {FIELD_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <Button
            variant="secondary"
            disabled={!ready}
            onMouseDown={keepSelection}
            onClick={() =>
              apply(onAddField({ kind, label, fill: defaultFill(kind) }), () => setLabel(""))
            }
          >
            강조 항목으로 지정
          </Button>
        </div>
        {fields.length > 0 && (
          <div className={styles.row}>
            <div className={styles.control}>
              <label htmlFor={`${id}-field`} className={styles.label}>
                기존 항목
              </label>
              <select
                id={`${id}-field`}
                className={styles.select}
                value={chosen}
                onChange={(e) => setTarget(e.target.value)}
              >
                {fields.map((f) => (
                  <option
                    key={f.key}
                    value={f.key}
                  >{`${f.label}(${KIND_LABELS[f.kind]}): ${f.original}`}</option>
                ))}
              </select>
            </div>
            <Button
              variant="secondary"
              disabled={!ready}
              onMouseDown={keepSelection}
              onClick={() => apply(onAddSpan(chosen))}
            >
              이 항목에 위치 추가
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

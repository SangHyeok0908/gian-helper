import { useId, useState } from "react";
import { missingRequired } from "../../core/admin/register";
import {
  REGISTER_COLUMNS,
  REQUIRED_COLUMNS,
  type ColumnMapping,
  type RegisterColumn,
} from "../../core/admin/types";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import styles from "./ColumnMappingForm.module.css";

export interface ColumnMappingFormProps {
  header: string[];
  suggested: ColumnMapping;
  onSubmit: (mapping: ColumnMapping) => void;
  onCancel: () => void;
}

// For a CSV whose column names differ from the register's: pick, for each register column, the file column that holds it.
export function ColumnMappingForm({
  header,
  suggested,
  onSubmit,
  onCancel,
}: ColumnMappingFormProps) {
  const [mapping, setMapping] = useState<ColumnMapping>(suggested);
  const id = useId();
  const choose = (column: RegisterColumn, value: string) => {
    const next = { ...mapping };
    if (value === "") delete next[column];
    else next[column] = Number(value);
    setMapping(next);
  };
  return (
    <Card title="열 대응">
      <p className={styles.text}>
        파일의 열 이름이 문서등록대장과 다릅니다. 열마다 파일의 어느 열을 쓸지 골라 주세요.
      </p>
      <div className={styles.grid}>
        {REGISTER_COLUMNS.map((column, i) => (
          <div key={column} className={styles.field}>
            <label htmlFor={`${id}-${i}`} className={styles.label}>
              {REQUIRED_COLUMNS.includes(column) ? `${column} (필수)` : column}
            </label>
            <select
              id={`${id}-${i}`}
              className={styles.select}
              value={mapping[column] ?? ""}
              onChange={(e) => choose(column, e.target.value)}
            >
              <option value="">(없음)</option>
              {header.map((name, index) => (
                <option key={index} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div className={styles.actions}>
        <Button disabled={missingRequired(mapping).length > 0} onClick={() => onSubmit(mapping)}>
          불러오기
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          취소
        </Button>
      </div>
    </Card>
  );
}

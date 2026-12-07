import type { EvalCase, EvalRow } from "../../core/evalMetrics";
import styles from "./EvalTable.module.css";

const ERROR_LABEL = {
  timeout: "시간 초과",
  "not-json": "JSON이 아님",
  failed: "실행 실패",
} as const;

export interface EvalTableProps {
  rows: EvalRow[];
  cases: Map<string, EvalCase>;
  onWrong(caseId: string, editId: number, wrong: boolean): void;
}

export function EvalTable({ rows, cases, onWrong }: EvalTableProps) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table} aria-label="사례별 결과">
        <thead>
          <tr>
            <th scope="col">사례</th>
            <th scope="col">요청</th>
            <th scope="col">과거 주제 표현(치환 → 자동)</th>
            <th scope="col">적용</th>
            <th scope="col">버려짐</th>
            <th scope="col">잘못 바뀐 표현</th>
            <th scope="col">시간(초)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.caseId}>
              <th scope="row">{r.caseId}</th>
              <td>{cases.get(r.caseId)?.request}</td>
              <td>{`${r.leftoverBefore} → ${r.leftoverAfter}`}</td>
              <td>
                {r.error ? (
                  <span className={styles.error}>{ERROR_LABEL[r.error]}</span>
                ) : (
                  r.applied.length
                )}
              </td>
              <td>{r.discarded}</td>
              <td>
                <ul className={styles.edits}>
                  {r.applied.map((a) => (
                    <li key={a.id}>
                      <span>{`${a.find} → ${a.replace}`}</span>
                      <label className={styles.check}>
                        <input
                          type="checkbox"
                          checked={r.wrongIds.includes(a.id)}
                          onChange={(e) => onWrong(r.caseId, a.id, e.target.checked)}
                        />
                        잘못 바뀜
                      </label>
                    </li>
                  ))}
                </ul>
              </td>
              <td>{(r.ms / 1000).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

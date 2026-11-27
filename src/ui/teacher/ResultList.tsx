import type { SearchOutcome } from "../../core/search/rank";
import type { DocType, GianDocument } from "../../core/types";
import { Card } from "../components/Card";
import { ResultItem } from "../components/ResultItem";
import { TypePicker } from "./TypePicker";
import styles from "./ResultList.module.css";

export interface ResultListProps {
  outcome: SearchOutcome | null; documents: GianDocument[]; docTypes: DocType[]; selectedId: string | null;
  onSelect(docId: string): void; onPickType(typeId: string): void;
}

export function ResultList({ outcome, documents, docTypes, selectedId, onSelect, onPickType }: ResultListProps) {
  const byId = new Map(documents.map((d) => [d.id, d]));
  const typeName = (id: string) => docTypes.find((t) => t.id === id)?.name ?? id;
  return (
    <Card step={2} title="유사한 과거 기안" className={styles.card}>
      {outcome?.noMatch && (
        <div className={styles.none}>
          <p className={styles.message}>유사한 기안을 찾지 못했습니다</p>
          <TypePicker types={docTypes} onPick={onPickType} />
        </div>
      )}
      {outcome && !outcome.noMatch && (
        <div role="listbox" aria-label="유사한 과거 기안" className={styles.list}>
          {outcome.hits.map((h) => {
            const doc = byId.get(h.docId);
            if (!doc) return null;
            const meta = [doc.schoolYear, typeName(doc.typeId), doc.department].filter((p) => p !== undefined && p !== "").join(" · ");
            return <ResultItem key={doc.id} title={doc.title} meta={meta} similarity={h.level === "high" ? "유사도 높음" : "유사도 보통"} selected={doc.id === selectedId} onSelect={() => onSelect(doc.id)} />;
          })}
        </div>
      )}
    </Card>
  );
}

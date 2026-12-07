import type { SearchOutcome } from "../../core/search/rank";
import type { DocType, GianDocument } from "../../core/types";
import { Card } from "../components/Card";
import { ResultItem } from "../components/ResultItem";
import { TypePicker } from "./TypePicker";
import styles from "./ResultList.module.css";

export interface ResultListProps {
  outcome: SearchOutcome | null;
  documents: GianDocument[];
  docTypes: DocType[];
  /** The selected document's id, or `template:<typeId>` while a default template is selected. */
  selectedId: string | null;
  /** The type chosen after a search found nothing, and its most recent documents (spec 7.3). */
  pickedType: string | null;
  typeDocs: GianDocument[];
  onSelect(docId: string): void;
  onPickType(typeId: string): void;
  onSelectTemplate(typeId: string): void;
}

const TYPE_LIST = "이 유형의 최근 기안";

export function ResultList({
  outcome,
  documents,
  docTypes,
  selectedId,
  pickedType,
  typeDocs,
  onSelect,
  onPickType,
  onSelectTemplate,
}: ResultListProps) {
  const byId = new Map(documents.map((d) => [d.id, d]));
  const typeName = (id: string) => docTypes.find((t) => t.id === id)?.name ?? id;
  const metaOf = (parts: (string | number | undefined)[]) =>
    parts.filter((p) => p !== undefined && p !== "").join(" · ");
  return (
    <Card step={2} title="유사한 과거 기안" className={styles.card}>
      {outcome?.noMatch && (
        <div className={styles.none}>
          <p className={styles.message}>유사한 기안을 찾지 못했습니다</p>
          <TypePicker types={docTypes} picked={pickedType} onPick={onPickType} />
          {pickedType !== null && (
            <>
              <p className={styles.listTitle}>{TYPE_LIST}</p>
              <div role="listbox" aria-label={TYPE_LIST} className={styles.list}>
                <ResultItem
                  title="기본 서식"
                  meta={typeName(pickedType)}
                  selected={selectedId === `template:${pickedType}`}
                  onSelect={() => onSelectTemplate(pickedType)}
                />
                {typeDocs.map((doc) => (
                  <ResultItem
                    key={doc.id}
                    title={doc.title}
                    meta={metaOf([doc.schoolYear, doc.producedOn, doc.department])}
                    selected={doc.id === selectedId}
                    onSelect={() => onSelect(doc.id)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {outcome && !outcome.noMatch && (
        <div role="listbox" aria-label="유사한 과거 기안" className={styles.list}>
          {outcome.hits.map((h) => {
            const doc = byId.get(h.docId);
            if (!doc) return null;
            return (
              <ResultItem
                key={doc.id}
                title={doc.title}
                meta={metaOf([doc.schoolYear, typeName(doc.typeId), doc.department])}
                similarity={h.level === "high" ? "유사도 높음" : "유사도 보통"}
                selected={doc.id === selectedId}
                onSelect={() => onSelect(doc.id)}
              />
            );
          })}
        </div>
      )}
    </Card>
  );
}

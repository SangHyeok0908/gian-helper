import type { Range } from "../../core/segments";
import type { Block, Field, UnitRef } from "../../core/types";
import { unitKey } from "../../core/units";
import { Card } from "../components/Card";
import { BlockView, SegmentedText } from "./BlockView";
import type { Selected } from "./useWriteSession";
import styles from "./SourceView.module.css";

function contentOf(selected: Exclude<Selected, null>): {
  title: string;
  body: Block[] | null;
  fields: Field[];
  docNumber?: string;
} {
  return selected.kind === "doc" ? selected.doc : selected.type.template;
}

export function SourceView({ selected }: { selected: Selected }) {
  const content = selected ? contentOf(selected) : null;
  const rangesFor = (ref: UnitRef): Range[] =>
    (content?.fields ?? []).flatMap((f) =>
      f.spans
        .filter((s) => unitKey(s) === unitKey(ref))
        .map((s): Range => ({ start: s.start, end: s.end, kind: "field" })),
    );

  return (
    <Card step={3} title="선택한 기안 원문">
      {content && (
        <>
          <div className={styles.titleLine}>
            <span className={styles.label}>제목</span>
            <span>
              <SegmentedText text={content.title} ranges={rangesFor({ in: "title" })} />
            </span>
          </div>
          <div className={styles.box}>
            {content.body ? (
              <BlockView body={content.body} rangesFor={rangesFor} />
            ) : (
              <div className={styles.notice}>
                {content.docNumber && (
                  <p className={styles.docNumber}>문서번호 {content.docNumber}</p>
                )}
                <p>K-에듀파인에서 원문을 열어 주세요</p>
              </div>
            )}
          </div>
          {content.body && (
            <p className={styles.help}>
              노란색으로 표시된 부분은 이번 기안에서 수정이 필요한 항목입니다.
            </p>
          )}
        </>
      )}
    </Card>
  );
}

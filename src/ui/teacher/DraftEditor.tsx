import { useEffect, useRef, useState } from "react";
import { canEditRow, deleteRow, insertRowAfter, replaceParagraph, setCellText } from "../../core/draftEdit";
import type { Finding } from "../../core/review";
import type { Range } from "../../core/segments";
import type { Draft, UnitRef } from "../../core/types";
import { setUnitText, unitKey } from "../../core/units";
import { Button } from "../components/Button";
import { SegmentedText } from "./BlockView";
import styles from "./DraftEditor.module.css";

export interface DraftEditorProps { draft: Draft; findings: Finding[]; onChange(next: Draft): void }

interface UnitProps { text: string; ranges: Range[]; label: string; editing: boolean; onStart(): void; onCommit(value: string): void; onCancel(): void }

function Unit({ text, ranges, label, editing, onStart, onCommit, onCancel }: UnitProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    cancelled.current = false;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  if (editing) {
    return (
      <textarea ref={(el) => { area.current = el; if (el) resize(el); }} className={styles.textarea} aria-label={label} defaultValue={text} rows={1}
        onInput={(e) => resize(e.currentTarget)}
        onBlur={(e) => { if (!cancelled.current) onCommit(e.currentTarget.value); }}
        onKeyDown={(e) => { if (e.key === "Escape") { cancelled.current = true; onCancel(); } }} />
    );
  }
  return (
    <span role="button" tabIndex={0} className={styles.read} onClick={onStart}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onStart(); } }}>
      <SegmentedText text={text} ranges={ranges} />
    </span>
  );
}

export function DraftEditor({ draft, findings, onChange }: DraftEditorProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const rangesFor = (ref: UnitRef): Range[] =>
    findings.filter((f) => unitKey(f.unit) === unitKey(ref)).map((f): Range => ({ start: f.start, end: f.end, kind: f.kind }));
  const done = () => setEditing(null);
  const commit = (next: Draft) => { done(); onChange(next); };
  const unitProps = (ref: UnitRef, label: string, text: string, save: (value: string) => Draft) => {
    const key = unitKey(ref);
    return { text, label, ranges: rangesFor(ref), editing: editing === key, onStart: () => setEditing(key), onCancel: done,
      onCommit: (value: string) => (value === text ? done() : commit(save(value))) };
  };

  return (
    <>
      <div className={styles.titleLine}>
        <span className={styles.label}>제목</span>
        <Unit {...unitProps({ in: "title" }, "초안 제목 편집", draft.title, (v) => setUnitText(draft, { in: "title" }, v))} />
      </div>
      <div className={styles.box}>
        <div className={styles.body}>
          {draft.body.map((block, b) => {
            if (block.type === "p") {
              return (
                <p key={b} className={styles.paragraph}>
                  <Unit {...unitProps({ in: "body", block: b }, "초안 문단 편집", block.text, (v) => ({ ...draft, body: replaceParagraph(draft.body, b, v) }))} />
                </p>
              );
            }
            return (
              <table key={b} className={styles.table}>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => {
                        const Tag = cell.header ? "th" : "td";
                        return (
                          <Tag key={c} colSpan={cell.colSpan} rowSpan={cell.rowSpan} className={styles.cell}>
                            <Unit {...unitProps({ in: "body", block: b, cell: [r, c] }, "초안 칸 편집", cell.text, (v) => ({ ...draft, body: setCellText(draft.body, b, [r, c], v) }))} />
                          </Tag>
                        );
                      })}
                      <td className={styles.rowTools}>
                        <Button variant="ghost" className={styles.rowButton} disabled={!canEditRow(block, r)}
                          onClick={() => commit({ ...draft, body: insertRowAfter(draft.body, b, r) })}>
                          <span aria-hidden="true">줄 추가</span><span className={styles.srOnly}>{`${r + 1}번째 줄 추가`}</span>
                        </Button>
                        <Button variant="ghost" className={styles.rowButton} disabled={!canEditRow(block, r)}
                          onClick={() => commit({ ...draft, body: deleteRow(draft.body, b, r) })}>
                          <span aria-hidden="true">줄 삭제</span><span className={styles.srOnly}>{`${r + 1}번째 줄 삭제`}</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })}
        </div>
      </div>
    </>
  );
}

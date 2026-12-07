import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  canEditRow,
  deleteRow,
  insertRowAfter,
  replaceParagraph,
  setCellText,
} from "../../core/draftEdit";
import type { Finding } from "../../core/review";
import type { Range } from "../../core/segments";
import type { Draft, TableBlock, UnitRef } from "../../core/types";
import { setUnitText, unitKey } from "../../core/units";
import { Button } from "../components/Button";
import { SegmentedText } from "./BlockView";
import styles from "./DraftEditor.module.css";

export interface DraftEditorProps {
  draft: Draft;
  findings: Finding[];
  recheckTables?: number[];
  onChange(next: Draft): void;
}

const RECHECK_TABLE = "표의 금액과 수량이 바뀐 내용과 맞는지 확인해 주세요";

interface UnitProps {
  text: string;
  ranges: Range[];
  label: string;
  editing: boolean;
  onStart(): void;
  onCommit(value: string): void;
  onCancel(): void;
  /** Enter finishes the edit instead of inserting a line break (the title). */
  singleLine?: boolean;
}

function Unit({
  text,
  ranges,
  label,
  editing,
  onStart,
  onCommit,
  onCancel,
  singleLine = false,
}: UnitProps) {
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
      <textarea
        ref={(el) => {
          area.current = el;
          if (el) resize(el);
        }}
        className={styles.textarea}
        aria-label={label}
        defaultValue={text}
        rows={1}
        onInput={(e) => resize(e.currentTarget)}
        onBlur={(e) => {
          if (!cancelled.current) onCommit(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return; // keys while composing Korean belong to the IME
          if (e.key === "Escape") {
            cancelled.current = true;
            onCancel();
          } else if (e.key === "Enter" && singleLine) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
      />
    );
  }
  return (
    <span
      role="button"
      tabIndex={0}
      className={styles.read}
      onClick={onStart}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onStart();
        }
      }}
    >
      <SegmentedText text={text} ranges={ranges} />
    </span>
  );
}

interface RowGeometry {
  offset: number;
  heights: number[];
}

const sameGeometry = (a: RowGeometry | null, b: RowGeometry) =>
  a !== null &&
  a.offset === b.offset &&
  a.heights.length === b.heights.length &&
  a.heights.every((h, i) => h === b.heights[i]);

// Measures the table's rows so the row tools beside it line up with them, and re-measures when it resizes.
function useRowGeometry(
  table: RefObject<HTMLTableElement | null>,
  block: TableBlock,
): RowGeometry | null {
  const [geometry, setGeometry] = useState<RowGeometry | null>(null);
  useLayoutEffect(() => {
    const el = table.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      const rows = Array.from(el.rows);
      const next = {
        offset: rows.length > 0 ? rows[0].getBoundingClientRect().top - top : 0,
        heights: rows.map((r) => r.getBoundingClientRect().height),
      };
      setGeometry((g) => (sameGeometry(g, next) ? g : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [table, block]);
  return geometry;
}

interface TableEditorProps {
  block: TableBlock;
  renderCell(r: number, c: number): ReactNode;
  onInsertAfter(r: number): void;
  onDelete(r: number): void;
}

// The row tools sit beside the <table>, not in it, so selecting and copying the table by hand
// picks up only the document's own cells.
function TableEditor({ block, renderCell, onInsertAfter, onDelete }: TableEditorProps) {
  const table = useRef<HTMLTableElement>(null);
  const geometry = useRowGeometry(table, block);
  return (
    <div className={styles.tableWrap}>
      <table ref={table} className={styles.table}>
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => {
                const Tag = cell.header ? "th" : "td";
                return (
                  <Tag
                    key={c}
                    colSpan={cell.colSpan}
                    rowSpan={cell.rowSpan}
                    className={styles.cell}
                  >
                    {renderCell(r, c)}
                  </Tag>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.rowTools} style={{ paddingTop: geometry?.offset }}>
        {block.rows.map((_, r) => (
          <div key={r} className={styles.rowToolsRow} style={{ height: geometry?.heights[r] }}>
            <Button
              variant="ghost"
              className={styles.rowButton}
              disabled={!canEditRow(block, r)}
              onClick={() => onInsertAfter(r)}
            >
              <span aria-hidden="true">줄 추가</span>
              <span className={styles.srOnly}>{`${r + 1}번째 줄 추가`}</span>
            </Button>
            <Button
              variant="ghost"
              className={styles.rowButton}
              disabled={!canEditRow(block, r)}
              onClick={() => onDelete(r)}
            >
              <span aria-hidden="true">줄 삭제</span>
              <span className={styles.srOnly}>{`${r + 1}번째 줄 삭제`}</span>
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DraftEditor({ draft, findings, recheckTables = [], onChange }: DraftEditorProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const rangesFor = (ref: UnitRef): Range[] =>
    findings
      .filter((f) => unitKey(f.unit) === unitKey(ref))
      .map((f): Range => ({ start: f.start, end: f.end, kind: f.kind }));
  const done = () => setEditing(null);
  const commit = (next: Draft) => {
    done();
    onChange(next);
  };
  const unitProps = (ref: UnitRef, label: string, text: string, save: (value: string) => Draft) => {
    const key = unitKey(ref);
    return {
      text,
      label,
      ranges: rangesFor(ref),
      editing: editing === key,
      onStart: () => setEditing(key),
      onCancel: done,
      onCommit: (value: string) => (value === text ? done() : commit(save(value))),
    };
  };

  return (
    <>
      <div className={styles.titleLine}>
        <span className={styles.label}>제목</span>
        <Unit
          singleLine
          {...unitProps({ in: "title" }, "초안 제목 편집", draft.title, (v) =>
            setUnitText(draft, { in: "title" }, v.replace(/[\r\n]+/g, " ")),
          )}
        />
      </div>
      <div className={styles.box}>
        <div className={styles.body}>
          {draft.body.map((block, b) => {
            if (block.type === "p") {
              return (
                <p key={b} className={styles.paragraph}>
                  <Unit
                    {...unitProps({ in: "body", block: b }, "초안 문단 편집", block.text, (v) => ({
                      ...draft,
                      body: replaceParagraph(draft.body, b, v),
                    }))}
                  />
                </p>
              );
            }
            return (
              <div key={b} className={styles.tableBlock}>
                {recheckTables.includes(b) && (
                  <p role="note" className={styles.tableNotice}>
                    {RECHECK_TABLE}
                  </p>
                )}
                <TableEditor
                  block={block}
                  renderCell={(r, c) => (
                    <Unit
                      {...unitProps(
                        { in: "body", block: b, cell: [r, c] },
                        "초안 칸 편집",
                        block.rows[r][c].text,
                        (v) => ({ ...draft, body: setCellText(draft.body, b, [r, c], v) }),
                      )}
                    />
                  )}
                  onInsertAfter={(r) =>
                    commit({ ...draft, body: insertRowAfter(draft.body, b, r) })
                  }
                  onDelete={(r) => commit({ ...draft, body: deleteRow(draft.body, b, r) })}
                />
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

import { toSegments, type Range } from "../../core/segments";
import type { Block, UnitRef } from "../../core/types";
import { Highlight } from "../components/Highlight";
import styles from "./BlockView.module.css";

// Segments are always computed from the unit's current text, so edited text never keeps stale ranges.
export function SegmentedText({ text, ranges }: { text: string; ranges: Range[] }) {
  return (
    <>
      {toSegments(text, ranges).map((s, i) =>
        s.kind === null ? (
          <span key={i}>{s.text}</span>
        ) : (
          <Highlight key={i} kind={s.kind}>
            {s.text}
          </Highlight>
        ),
      )}
    </>
  );
}

export function BlockView({
  body,
  rangesFor,
}: {
  body: Block[];
  rangesFor(ref: UnitRef): Range[];
}) {
  return (
    <div className={styles.body}>
      {body.map((block, b) => {
        if (block.type === "p") {
          return (
            <p key={b} className={styles.paragraph}>
              <SegmentedText text={block.text} ranges={rangesFor({ in: "body", block: b })} />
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
                      <Tag
                        key={c}
                        colSpan={cell.colSpan}
                        rowSpan={cell.rowSpan}
                        className={styles.cell}
                      >
                        <SegmentedText
                          text={cell.text}
                          ranges={rangesFor({ in: "body", block: b, cell: [r, c] })}
                        />
                      </Tag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { MarkedContent } from "../../core/admin/types";
import type { FieldCandidate } from "../../core/detect/field";
import type { PiiCandidate } from "../../core/detect/pii";
import { MASK_TOKENS, type Loc, type UnitRef } from "../../core/types";
import { unitKey } from "../../core/units";
import { Button } from "../components/Button";
import { Highlight } from "../components/Highlight";
import { KIND_LABELS, MASK_LABELS } from "./markLabels";
import { selectionToLoc, type SelectionResult } from "./selectionLoc";
import styles from "./MarkedSourceView.module.css";

export interface MarkedSourceViewProps {
  content: MarkedContent;
  pii: PiiCandidate[];
  fieldCands: FieldCandidate[];
  locked: boolean;
  onSelection(r: SelectionResult): void;
  onDeleteTable?(block: number): void;
  onTableToLines?(block: number): void;
}

type DecoType = "mask" | "field" | "pii" | "cand";
interface Deco {
  start: number;
  end: number;
  type: DecoType;
  title: string;
}
const PRIORITY: DecoType[] = ["mask", "field", "pii", "cand"];

function decorations(
  content: MarkedContent,
  pii: PiiCandidate[],
  fieldCands: FieldCandidate[],
): Map<string, Deco[]> {
  const map = new Map<string, Deco[]>();
  const add = (loc: Loc, type: DecoType, title: string) =>
    map.set(unitKey(loc), [
      ...(map.get(unitKey(loc)) ?? []),
      { start: loc.start, end: loc.end, type, title },
    ]);
  content.masks.forEach((m) => add(m, "mask", `가림: ${MASK_TOKENS[m.category]}`));
  content.fields.forEach((f) => f.spans.forEach((s) => add(s, "field", f.label)));
  pii.forEach((c) => add(c.loc, "pii", `개인정보 후보: ${MASK_LABELS[c.category]}`));
  fieldCands.forEach((c) =>
    add(c.loc, "cand", `강조 항목 후보: ${c.label}(${KIND_LABELS[c.kind]})`),
  );
  return map;
}

/** The unit's text cut at every decoration edge; only the unit's own characters are rendered. */
function MarkedText({ text, decos }: { text: string; decos: Deco[] }): ReactNode {
  if (decos.length === 0) return text;
  const cuts = [
    ...new Set([
      0,
      text.length,
      ...decos.flatMap((d) => [d.start, d.end]).filter((n) => n > 0 && n < text.length),
    ]),
  ].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((from, i) => {
    const to = cuts[i + 1];
    const piece = text.slice(from, to);
    const over = decos.filter((d) => d.start <= from && to <= d.end);
    if (over.length === 0) return <span key={from}>{piece}</span>;
    const main = PRIORITY.map((t) => over.find((d) => d.type === t)).find(
      (d) => d !== undefined,
    ) as Deco;
    const types = new Set(over.map((d) => d.type));
    const className =
      [
        types.has("mask") && styles.mask,
        (types.has("pii") || types.has("cand")) && styles.candidate,
      ]
        .filter(Boolean)
        .join(" ") || undefined;
    return (
      <span key={from} title={main.title} className={className}>
        {types.has("field") && !types.has("mask") ? (
          <Highlight kind="field">{piece}</Highlight>
        ) : (
          piece
        )}
      </span>
    );
  });
}

export function MarkedSourceView({
  content,
  pii,
  fieldCands,
  locked,
  onSelection,
  onDeleteTable,
  onTableToLines,
}: MarkedSourceViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const report = useRef(onSelection);
  useEffect(() => {
    report.current = onSelection;
  });

  useEffect(() => {
    const onChange = () => {
      const el = root.current;
      const sel = document.getSelection();
      // A selection elsewhere on the page (an input, a button) keeps the last body selection for the toolbar.
      if (
        !el ||
        !sel ||
        sel.rangeCount === 0 ||
        (!el.contains(sel.anchorNode) && !el.contains(sel.focusNode))
      )
        return;
      report.current(selectionToLoc(el, sel));
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);

  const decos = useMemo(() => decorations(content, pii, fieldCands), [content, pii, fieldCands]);
  const unit = (ref: UnitRef, text: string) => (
    <MarkedText text={text} decos={decos.get(unitKey(ref)) ?? []} />
  );
  const tableTools = !locked && (onDeleteTable || onTableToLines);

  return (
    <div ref={root} className={styles.view}>
      <div className={styles.titleRow}>
        <span className={styles.titleLabel}>제목</span>
        <div data-unit="title" className={styles.title}>
          {unit({ in: "title" }, content.title)}
        </div>
      </div>
      {content.body === null ? (
        <p className={styles.empty}>본문이 없습니다. 목록만 있는 기안으로 내보냅니다.</p>
      ) : (
        <div className={styles.body}>
          {content.body.map((block, b) => {
            if (block.type === "p")
              return (
                <p
                  key={b}
                  data-unit={unitKey({ in: "body", block: b })}
                  className={styles.paragraph}
                >
                  {unit({ in: "body", block: b }, block.text)}
                </p>
              );
            return (
              <div key={b} className={styles.tableBlock}>
                {tableTools && (
                  <div className={styles.tableTools}>
                    {onDeleteTable && (
                      <Button
                        variant="ghost"
                        className={styles.tool}
                        onClick={() => onDeleteTable(b)}
                      >
                        표 삭제
                      </Button>
                    )}
                    {onTableToLines && (
                      <Button
                        variant="ghost"
                        className={styles.tool}
                        onClick={() => onTableToLines(b)}
                      >
                        글자 줄로 바꾸기
                      </Button>
                    )}
                  </div>
                )}
                <table className={styles.table}>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, c) => {
                          const Cell = cell.header ? "th" : "td";
                          const ref: UnitRef = { in: "body", block: b, cell: [r, c] };
                          return (
                            <Cell
                              key={c}
                              data-unit={unitKey(ref)}
                              colSpan={cell.colSpan}
                              rowSpan={cell.rowSpan}
                              className={styles.cell}
                            >
                              {unit(ref, cell.text)}
                            </Cell>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

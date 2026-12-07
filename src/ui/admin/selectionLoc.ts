import type { Loc } from "../../core/types";
import { parseUnitKey } from "../../core/units";

/**
 * 글자 단위 요소에는 data-unit={unitKey(ref)}를 붙이고, 그 안에는 그 단위의 글자만 넣는다(표지 이름 등은 title 속성으로).
 * 그래야 Range.toString()으로 센 위치가 그 단위 글자의 UTF-16 위치와 같다.
 */
export type SelectionResult =
  { ok: true; loc: Loc; text: string } | { ok: false; reason: "empty" | "multi-unit" };

const EMPTY: SelectionResult = { ok: false, reason: "empty" };
const MULTI: SelectionResult = { ok: false, reason: "multi-unit" };

function unitOf(root: HTMLElement, node: Node): HTMLElement | null {
  const el = node instanceof Element ? node : node.parentElement;
  const unit = el?.closest<HTMLElement>("[data-unit]") ?? null;
  return unit && root.contains(unit) ? unit : null;
}

/** The part of `range` inside `unit`'s contents. */
function clip(range: Range, unit: HTMLElement): Range {
  const inner = document.createRange();
  inner.selectNodeContents(unit);
  if (range.compareBoundaryPoints(Range.START_TO_START, inner) > 0)
    inner.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(Range.END_TO_END, inner) < 0)
    inner.setEnd(range.endContainer, range.endOffset);
  return inner;
}

export function selectionToLoc(root: HTMLElement, sel: Selection | null): SelectionResult {
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return EMPTY;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) && !root.contains(range.endContainer)) return EMPTY;
  const text = range.toString();
  if (text === "") return EMPTY;
  // A selection that only touches a neighbouring unit at its edge (a triple-click ends at the next unit's start)
  // belongs to the one unit holding all of its text.
  const units = [unitOf(root, range.startContainer), unitOf(root, range.endContainer)].filter(
    (u): u is HTMLElement => u !== null,
  );
  const unit = units.find((u) => clip(range, u).toString() === text);
  if (!unit) return MULTI;
  const inner = clip(range, unit);
  const before = document.createRange();
  before.setStart(unit, 0);
  before.setEnd(inner.startContainer, inner.startOffset);
  const start = before.toString().length;
  return {
    ok: true,
    loc: { ...parseUnitKey(unit.dataset.unit as string), start, end: start + text.length },
    text,
  };
}

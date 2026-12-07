// @vitest-environment jsdom
import { selectionToLoc } from "./selectionLoc";

function setup(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = [
    '<div data-unit="title">제목<span title="가림: ○○○">글자</span></div>',
    '<p data-unit="b0">가나<mark>다라</mark>마</p>',
    '<p data-unit="b1">바사</p>',
    '<table><tbody><tr><td data-unit="b2:0:0">칸</td><td data-unit="b2:0:1">아자차</td></tr></tbody></table>',
  ].join("");
  document.body.replaceChildren(root);
  return root;
}

const unit = (root: HTMLElement, key: string) =>
  root.querySelector(`[data-unit="${key}"]`) as HTMLElement;
const textNodes = (el: Node): Text[] => {
  const out: Text[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) out.push(walk.currentNode as Text);
  return out;
};

function select(startNode: Node, startOffset: number, endNode: Node, endOffset: number): Selection {
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  const sel = document.getSelection() as Selection;
  sel.removeAllRanges();
  sel.addRange(range);
  return sel;
}

test("한 문단 안에서 요소 경계를 넘는 선택은 그 문단의 글자 위치", () => {
  const root = setup();
  const [ga, da] = textNodes(unit(root, "b0"));
  const sel = select(ga, 1, da, 1);
  expect(selectionToLoc(root, sel)).toEqual({
    ok: true,
    loc: { in: "body", block: 0, start: 1, end: 3 },
    text: "나다",
  });
});

test("제목과 표의 칸", () => {
  const root = setup();
  const [, gul] = textNodes(unit(root, "title"));
  expect(selectionToLoc(root, select(gul, 0, gul, 2))).toEqual({
    ok: true,
    loc: { in: "title", start: 2, end: 4 },
    text: "글자",
  });
  const [cell] = textNodes(unit(root, "b2:0:1"));
  expect(selectionToLoc(root, select(cell, 1, cell, 3))).toEqual({
    ok: true,
    loc: { in: "body", block: 2, cell: [0, 1], start: 1, end: 3 },
    text: "자차",
  });
});

test("두 문단에 걸친 선택은 여러 단위", () => {
  const root = setup();
  const [ga] = textNodes(unit(root, "b0"));
  const [ba] = textNodes(unit(root, "b1"));
  expect(selectionToLoc(root, select(ga, 1, ba, 1))).toEqual({ ok: false, reason: "multi-unit" });
});

test("문단 끝까지 고르면서 다음 문단의 처음에서 끝난 선택은 앞 문단만", () => {
  const root = setup();
  const [ga] = textNodes(unit(root, "b0"));
  const sel = select(ga, 0, unit(root, "b1"), 0);
  expect(selectionToLoc(root, sel)).toEqual({
    ok: true,
    loc: { in: "body", block: 0, start: 0, end: 5 },
    text: "가나다라마",
  });
});

test("선택이 없거나 비어 있거나 본문 밖이면 empty", () => {
  const root = setup();
  expect(selectionToLoc(root, null)).toEqual({ ok: false, reason: "empty" });
  const [ga] = textNodes(unit(root, "b0"));
  expect(selectionToLoc(root, select(ga, 1, ga, 1))).toEqual({ ok: false, reason: "empty" });
  const outside = document.createElement("p");
  outside.textContent = "바깥 글자";
  document.body.append(outside);
  const [o] = textNodes(outside);
  expect(selectionToLoc(root, select(o, 0, o, 2))).toEqual({ ok: false, reason: "empty" });
});

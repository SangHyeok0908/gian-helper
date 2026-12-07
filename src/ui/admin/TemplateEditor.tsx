import { useId, useMemo, useRef, useState } from "react";
import { maskContent } from "../../core/admin/exportDoc";
import { setUnitTextClearing, templateFromDocument } from "../../core/admin/template";
import type { MarkedContent } from "../../core/admin/types";
import {
  addField,
  addSpan,
  candidateKey,
  candidates,
  defaultFill,
  deleteBlock,
  dismiss,
  removeSpan,
  subjectSuggestions,
  tableToLines,
  updateField,
  type EditResult,
} from "../../core/admin/workDoc";
import { validateContent } from "../../core/dataFile";
import type { DocType, Loc, UnitRef } from "../../core/types";
import { getUnitText, listUnits, unitKey } from "../../core/units";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InputField } from "../components/InputField";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import { CandidatePanel } from "./CandidatePanel";
import { MarkList } from "./MarkList";
import { MarkedSourceView } from "./MarkedSourceView";
import { locLabel, type EditOutcome } from "./markLabels";
import { SelectionToolbar } from "./SelectionToolbar";
import type { SelectionResult } from "./selectionLoc";
import { StorageError, useAdmin } from "./useAdminStore";
import styles from "./TemplateEditor.module.css";

const MSG = {
  notFound: "기본 서식을 찾을 수 없습니다.",
  needName: "유형 이름을 입력해 주세요.",
  noReviewed: "검수를 마친 기안이 있어야 서식을 만들 수 있습니다.",
  replace: "지금 서식을 지우고 선택한 기안으로 바꿉니다. 계속할까요?",
  clearsMarks: "이 부분의 강조 항목이 지워집니다. 필요하면 다시 지정해 주세요.",
  saved: "서식을 저장했습니다.",
};
const NO_SELECTION: SelectionResult = { ok: false, reason: "empty" };

export function TemplateEditor({ id }: { id: string }) {
  const { snapshot } = useAdmin();
  const type = snapshot.docTypes.find((t) => t.id === id);
  if (!type) {
    return (
      <div className={styles.missing}>
        <p className={styles.missingText}>{MSG.notFound}</p>
        <a href="#/admin/types">기본 서식으로</a>
      </div>
    );
  }
  // Keyed by id: the editor keeps its own working copy of one template.
  return <Editor key={id} type={type} />;
}

const toContent = (t: DocType["template"]): MarkedContent => ({
  title: t.title,
  body: t.body,
  fields: t.fields,
  masks: [],
  dismissed: [],
});
const hasContent = (c: MarkedContent) =>
  c.title !== "" || (c.body?.length ?? 0) > 0 || c.fields.length > 0;

/** Applies `edit` to each item in turn; the rejected ones are skipped and the first reason kept. */
function applyAll<T>(
  doc: MarkedContent,
  items: T[],
  edit: (d: MarkedContent, item: T) => EditResult<MarkedContent>,
): { doc: MarkedContent; message: string | null } {
  let current = doc;
  let message: string | null = null;
  for (const item of items) {
    const r = edit(current, item);
    if (r.ok) current = r.doc;
    else message ??= r.message;
  }
  return { doc: current, message };
}

const unitLabel = (ref: UnitRef) => locLabel({ ...ref, start: 0, end: 0 });

function Editor({ type }: { type: DocType }) {
  const store = useAdmin();
  const { docs } = store.snapshot;
  const importId = useId();
  const [name, setName] = useState(type.name);
  const [doc, setDoc] = useState<MarkedContent>(() => toContent(type.template));
  const latest = useRef(doc);
  const [selection, setSelection] = useState<SelectionResult>(NO_SELECTION);
  const [editing, setEditing] = useState<{ ref: UnitRef; draft: string } | null>(null);
  const [pick, setPick] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const reviewed = useMemo(() => {
    const done = docs.filter((d) => d.reviewed);
    return [
      ...done.filter((d) => d.typeId === type.id),
      ...done.filter((d) => d.typeId !== type.id),
    ];
  }, [docs, type.id]);
  const chosen = reviewed.some((d) => d.id === pick) ? pick : (reviewed[0]?.id ?? "");
  const found = useMemo(() => candidates(doc), [doc]);
  const suggestions = useMemo(() => subjectSuggestions(doc), [doc]);
  const subject = doc.fields.find((f) => f.kind === "subject");
  const units = useMemo(() => listUnits(doc), [doc]);

  const commit = (next: MarkedContent) => {
    // Offsets of a selection made in the old text point at other text now.
    if (next.title !== latest.current.title || next.body !== latest.current.body)
      setSelection(NO_SELECTION);
    latest.current = next;
    setDoc(next);
    setNotice(null);
    setProblems([]);
  };
  const apply = (result: EditResult<MarkedContent>): EditOutcome => {
    if (!result.ok) return result.message;
    if (result.doc.body !== latest.current.body) setEditing(null);
    commit(result.doc);
    return null;
  };
  const applyMany = ({
    doc: next,
    message,
  }: {
    doc: MarkedContent;
    message: string | null;
  }): EditOutcome => {
    if (next !== latest.current) commit(next);
    return message;
  };
  const report = (outcome: EditOutcome) => {
    if (outcome !== null) setProblems([outcome]);
  };
  const selectedLoc = (): Loc | null => {
    if (!selection.ok) return null;
    let text: string;
    try {
      text = getUnitText(latest.current, selection.loc);
    } catch {
      text = "";
    }
    if (text.slice(selection.loc.start, selection.loc.end) === selection.text) return selection.loc;
    setSelection(NO_SELECTION);
    return null;
  };
  const onToolbar = (edit: (loc: Loc) => EditResult<MarkedContent>): EditOutcome => {
    const loc = selectedLoc();
    if (!loc) return null;
    const outcome = apply(edit(loc));
    if (outcome === null) {
      setSelection(NO_SELECTION);
      document.getSelection()?.removeAllRanges();
    }
    return outcome;
  };

  const importDoc = () => {
    const source = docs.find((d) => d.id === chosen);
    if (!source) return;
    if (hasContent(latest.current) && !window.confirm(MSG.replace)) return;
    const masked = maskContent(source);
    if (!masked.ok) {
      setProblems(masked.messages);
      setNotice(null);
      return;
    }
    const t = templateFromDocument(masked.content);
    setEditing(null);
    commit({ ...t, masks: [], dismissed: [] });
  };

  const startEdit = (ref: UnitRef) => setEditing({ ref, draft: getUnitText(latest.current, ref) });
  const applyEdit = () => {
    if (!editing) return;
    if (editing.draft !== getUnitText(latest.current, editing.ref))
      commit(setUnitTextClearing(latest.current, editing.ref, editing.draft));
    setEditing(null);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (trimmed === "") {
      setProblems([MSG.needName]);
      setNotice(null);
      return;
    }
    const current = latest.current;
    const template = { title: current.title, body: current.body ?? [], fields: current.fields };
    const errors = validateContent({ ...template, masks: [] }, "");
    if (errors.length > 0) {
      setProblems(errors.map((e) => e.message));
      setNotice(null);
      return;
    }
    try {
      await store.saveDocTypes(
        store.snapshot.docTypes.map((t) =>
          t.id === type.id ? { id: t.id, name: trimmed, template } : t,
        ),
      );
      setProblems([]);
      setNotice(MSG.saved);
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      setNotice(null);
      setProblems([STORAGE_ERROR]);
    }
  };

  return (
    <div className={styles.screen}>
      <header className={styles.head}>
        <h2 className={styles.title}>{`기본 서식 편집: ${type.name}`}</h2>
        <div className={styles.headActions}>
          <a href="#/admin/types">기본 서식으로</a>
          <Button onClick={() => void save()}>저장</Button>
        </div>
      </header>
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <ErrorAlert errors={problems.map((message) => ({ message }))} />

      <Card title="서식 정보">
        <div className={styles.info}>
          <InputField label="유형 이름" value={name} onChange={setName} className={styles.grow} />
          {reviewed.length === 0 ? (
            <p className={styles.hint}>{MSG.noReviewed}</p>
          ) : (
            <div className={styles.import}>
              <div className={styles.control}>
                <label htmlFor={importId} className={styles.label}>
                  검수한 기안에서 가져오기
                </label>
                <select
                  id={importId}
                  className={styles.select}
                  value={chosen}
                  onChange={(e) => setPick(e.target.value)}
                >
                  {reviewed.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </div>
              <Button variant="secondary" onClick={importDoc}>
                가져오기
              </Button>
            </div>
          )}
        </div>
      </Card>

      <div className={styles.columns}>
        <div className={styles.main}>
          <Card title="서식 본문" className={styles.source}>
            <SelectionToolbar
              selection={selection}
              fields={doc.fields}
              allowMasks={false}
              onAddField={(def) => onToolbar((loc) => addField(latest.current, loc, def))}
              onAddSpan={(key) => onToolbar((loc) => addSpan(latest.current, key, loc))}
            />
            <MarkedSourceView
              content={doc}
              pii={[]}
              fieldCands={found.fields}
              locked={false}
              onSelection={setSelection}
              onDeleteTable={(b) => report(apply(deleteBlock(latest.current, b)))}
              onTableToLines={(b) => report(apply(tableToLines(latest.current, b)))}
            />
          </Card>
          <Card title="글자 고치기 목록">
            <ul className={styles.units}>
              {units.map((ref) => {
                const key = unitKey(ref);
                const text = getUnitText(doc, ref);
                const open = editing !== null && unitKey(editing.ref) === key;
                const marked = doc.fields.some((f) => f.spans.some((s) => unitKey(s) === key));
                return (
                  <li key={key} className={styles.unit}>
                    <div className={styles.unitHead}>
                      <span className={styles.unitLabel}>{unitLabel(ref)}</span>
                      <span className={styles.unitText}>{text}</span>
                      {!open && (
                        <Button
                          variant="ghost"
                          className={styles.small}
                          onClick={() => startEdit(ref)}
                        >
                          글자 고치기
                        </Button>
                      )}
                    </div>
                    {open && editing && (
                      <div className={styles.edit}>
                        <textarea
                          aria-label={`${unitLabel(ref)} 글자`}
                          className={styles.textarea}
                          value={editing.draft}
                          onChange={(e) => setEditing({ ref, draft: e.target.value })}
                        />
                        {marked && <p className={styles.warn}>{MSG.clearsMarks}</p>}
                        <div className={styles.editButtons}>
                          <Button className={styles.small} onClick={applyEdit}>
                            적용
                          </Button>
                          <Button
                            variant="ghost"
                            className={styles.small}
                            onClick={() => setEditing(null)}
                          >
                            취소
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
        <div className={styles.side}>
          <Card title="후보">
            <CandidatePanel
              fields={found.fields}
              suggestions={subject ? suggestions.length : 0}
              onConfirm={(c) =>
                apply(
                  addField(latest.current, c.loc, {
                    kind: c.kind,
                    label: c.label,
                    fill: defaultFill(c.kind),
                  }),
                )
              }
              onConfirmAll={() =>
                applyMany(
                  applyAll(latest.current, found.fields, (d, c) =>
                    addField(d, c.loc, { kind: c.kind, label: c.label, fill: defaultFill(c.kind) }),
                  ),
                )
              }
              onDismiss={(c) => commit(dismiss(latest.current, candidateKey(c)))}
              onAddSuggestions={() =>
                subject
                  ? applyMany(
                      applyAll(latest.current, subjectSuggestions(latest.current), (d, loc) =>
                        addSpan(d, subject.key, loc),
                      ),
                    )
                  : null
              }
            />
          </Card>
          <Card title="지정한 항목">
            <MarkList
              content={doc}
              showMasks={false}
              locked={false}
              onUpdateField={(key, patch) => apply(updateField(latest.current, key, patch))}
              onRemoveSpan={(key, i) => apply(removeSpan(latest.current, key, i))}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}

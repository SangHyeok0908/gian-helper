import { useId, useMemo, useRef, useState } from "react";
import { maskContent } from "../../core/admin/exportDoc";
import type { WorkDoc } from "../../core/admin/types";
import {
  addField,
  addMask,
  addSpan,
  candidateKey,
  candidates,
  defaultFill,
  deleteBlock,
  dismiss,
  removeMask,
  removeSpan,
  setBody,
  subjectSuggestions,
  tableToLines,
  updateField,
  type EditResult,
} from "../../core/admin/workDoc";
import type { Block, Loc } from "../../core/types";
import { getUnitText } from "../../core/units";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InputField } from "../components/InputField";
import { Tag } from "../components/Tag";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import { BodyInput } from "./BodyInput";
import { CandidatePanel } from "./CandidatePanel";
import { docStatus } from "./ListScreen";
import { MarkList } from "./MarkList";
import { MarkedSourceView } from "./MarkedSourceView";
import type { EditOutcome } from "./markLabels";
import { SelectionToolbar } from "./SelectionToolbar";
import type { SelectionResult } from "./selectionLoc";
import { StorageError, useAdmin } from "./useAdminStore";
import styles from "./DocReviewScreen.module.css";

const MSG = {
  notFound: "기안을 찾을 수 없습니다.",
  locked: "불러온 기안은 본문과 가린 부분을 고칠 수 없습니다.",
  noTypes: "기안 유형을 먼저 만들어 주세요.",
  needType: "기안 유형을 지정해 주세요.",
  reviewed: "검수를 마쳤습니다.",
  replaceBody: "본문을 바꾸면 본문에 지정한 항목이 모두 지워집니다. 계속할까요?",
};
const NO_SELECTION: SelectionResult = { ok: false, reason: "empty" };

export function DocReviewScreen({ id }: { id: string }) {
  const { snapshot } = useAdmin();
  const stored = snapshot.docs.find((d) => d.id === id);
  if (!stored) {
    return (
      <div className={styles.missing}>
        <p className={styles.missingText}>{MSG.notFound}</p>
        <a href="#/admin">목록으로</a>
      </div>
    );
  }
  // Keyed by id: the screen keeps its own working copy of one document.
  return <DocReview key={id} initial={stored} />;
}

const hasBodyMarks = (doc: WorkDoc) =>
  doc.masks.some((m) => m.in === "body") ||
  doc.fields.some((f) => f.spans.some((s) => s.in === "body"));

/** Applies `edit` to each item in turn from `doc`; the items that are rejected are skipped and the first reason kept. */
function applyAll<T>(
  doc: WorkDoc,
  items: T[],
  edit: (d: WorkDoc, item: T) => EditResult<WorkDoc>,
): { doc: WorkDoc; message: string | null } {
  let current = doc;
  let message: string | null = null;
  for (const item of items) {
    const r = edit(current, item);
    if (r.ok) current = r.doc;
    else message ??= r.message;
  }
  return { doc: current, message };
}

function DocReview({ initial }: { initial: WorkDoc }) {
  const store = useAdmin();
  const { docTypes } = store.snapshot;
  const typeSelectId = useId();
  // Edits apply to the working copy at once and are saved through the store's queue in order, so a quick
  // second click builds on the first even before IndexedDB has answered.
  const [doc, setDoc] = useState(initial);
  const latest = useRef(initial);
  const saved = useRef(initial);
  const [selection, setSelection] = useState<SelectionResult>(NO_SELECTION);
  const [department, setDepartment] = useState(initial.department ?? "");
  const [notice, setNotice] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const locked = doc.origin === "imported";
  const found = useMemo(() => candidates(doc), [doc]);
  const suggestions = useMemo(() => subjectSuggestions(doc), [doc]);

  /** Saves `next` (검수 완료 only when asked); resolves false when storage failed. */
  const persist = async (next: WorkDoc, reviewed = false): Promise<boolean> => {
    const out = { ...next, reviewed };
    // Offsets of a selection made in the old body point at other text now.
    if (out.body !== latest.current.body) setSelection(NO_SELECTION);
    latest.current = out;
    setDoc(out);
    setNotice(null);
    setProblems([]);
    try {
      await store.saveDoc(out, { reviewed });
      saved.current = out;
      return true;
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      latest.current = saved.current;
      setDoc(saved.current);
      setProblems([STORAGE_ERROR]);
      return false;
    }
  };
  const apply = (result: EditResult<WorkDoc>): EditOutcome => {
    if (!result.ok) return result.message;
    void persist(result.doc);
    return null;
  };
  const applyMany = ({
    doc: next,
    message,
  }: {
    doc: WorkDoc;
    message: string | null;
  }): EditOutcome => {
    if (next !== latest.current) void persist(next);
    return message;
  };
  const report = (outcome: EditOutcome) => {
    if (outcome !== null) setProblems([outcome]);
  };
  /** The current selection, only while its offsets still hold the selected text in the working copy. */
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
  const onToolbar = (edit: (loc: Loc) => EditResult<WorkDoc>): EditOutcome => {
    const loc = selectedLoc();
    return loc ? onSelected(apply(edit(loc))) : null;
  };
  // A toolbar edit that went through consumes the selection.
  const onSelected = (outcome: EditOutcome): EditOutcome => {
    if (outcome === null) {
      setSelection(NO_SELECTION);
      document.getSelection()?.removeAllRanges();
    }
    return outcome;
  };

  const onBody = (body: Block[] | null) => {
    if (hasBodyMarks(latest.current) && !window.confirm(MSG.replaceBody)) return;
    report(apply(setBody(latest.current, body)));
  };
  const saveDepartment = () => {
    const value = department.trim();
    if (value !== (latest.current.department ?? ""))
      void persist({ ...latest.current, department: value || undefined });
  };
  const finishReview = async () => {
    const current = latest.current;
    setNotice(null);
    if (!current.typeId || !docTypes.some((t) => t.id === current.typeId)) {
      setProblems([MSG.needType]);
      return;
    }
    const masked = maskContent(current);
    if (!masked.ok) {
      setProblems(masked.messages);
      return;
    }
    if (await persist(current, true)) setNotice(MSG.reviewed);
  };

  const status = docStatus(doc);
  const subject = doc.fields.find((f) => f.kind === "subject");

  return (
    <div className={styles.screen}>
      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 className={styles.title}>{doc.title}</h2>
          <dl className={styles.meta}>
            <div>
              <dt>문서번호</dt>
              <dd>{doc.docNumber ?? "-"}</dd>
            </div>
            <div>
              <dt>등록일자</dt>
              <dd>{doc.producedOn ?? "-"}</dd>
            </div>
            <div>
              <dt>학년도</dt>
              <dd>{doc.schoolYear}</dd>
            </div>
          </dl>
        </div>
        <div className={styles.headActions}>
          <span data-testid="doc-status">
            <Tag tone={status === "검수 완료" ? "success" : "neutral"}>{status}</Tag>
          </span>
          <Button onClick={() => void finishReview()}>검수 완료</Button>
        </div>
      </header>
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <ErrorAlert errors={problems.map((message) => ({ message }))} />

      <Card title="기안 정보">
        <div className={styles.info}>
          <div className={styles.control}>
            {docTypes.length === 0 ? (
              <>
                <span className={styles.label}>기안 유형</span>
                <p className={styles.noTypes}>
                  <span>{MSG.noTypes}</span>
                  <a href="#/admin/types">기본 서식으로 가기</a>
                </p>
              </>
            ) : (
              <>
                <label htmlFor={typeSelectId} className={styles.label}>
                  기안 유형
                </label>
                <select
                  id={typeSelectId}
                  className={styles.select}
                  value={doc.typeId ?? ""}
                  onChange={(e) =>
                    void persist({ ...latest.current, typeId: e.target.value || undefined })
                  }
                >
                  <option value="">(선택)</option>
                  {docTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            {doc.linkType && <span className={styles.hint}>{`연계유형: ${doc.linkType}`}</span>}
          </div>
          <div onBlur={saveDepartment}>
            <InputField label="부서" value={department} onChange={setDepartment} />
          </div>
        </div>
      </Card>

      <Card title="본문 입력">
        {locked ? (
          <p className={styles.locked}>{MSG.locked}</p>
        ) : (
          <BodyInput docNumber={doc.docNumber} onBody={onBody} allowEmpty disabled={false} />
        )}
      </Card>

      <div className={styles.columns}>
        <Card title="본문" className={styles.source}>
          <SelectionToolbar
            selection={selection}
            fields={doc.fields}
            allowMasks={!locked}
            onMask={(category) => onToolbar((loc) => addMask(latest.current, loc, category))}
            onAddField={(def) => onToolbar((loc) => addField(latest.current, loc, def))}
            onAddSpan={(key) => onToolbar((loc) => addSpan(latest.current, key, loc))}
          />
          <MarkedSourceView
            content={doc}
            pii={locked ? [] : found.pii}
            fieldCands={found.fields}
            locked={locked}
            onSelection={setSelection}
            onDeleteTable={(b) => report(apply(deleteBlock(latest.current, b)))}
            onTableToLines={(b) => report(apply(tableToLines(latest.current, b)))}
          />
        </Card>
        <div className={styles.side}>
          <Card title="후보">
            <CandidatePanel
              pii={locked ? undefined : found.pii}
              fields={found.fields}
              suggestions={subject ? suggestions.length : 0}
              onMask={(c) => apply(addMask(latest.current, c.loc, c.category))}
              onMaskAll={() =>
                applyMany(
                  applyAll(latest.current, found.pii, (d, c) => addMask(d, c.loc, c.category)),
                )
              }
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
              onDismiss={(c) => void persist(dismiss(latest.current, candidateKey(c)))}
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
              showMasks
              locked={locked}
              onRemoveMask={(i) => apply(removeMask(latest.current, i))}
              onUpdateField={(key, patch) => apply(updateField(latest.current, key, patch))}
              onRemoveSpan={(key, i) => apply(removeSpan(latest.current, key, i))}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}

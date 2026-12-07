import { useId, useMemo, useState } from "react";
import { ADMIN } from "../../config";
import { FLAG_LABELS, rowFlags, type SelectionRules } from "../../core/admin/selection";
import {
  REGISTER_COLUMNS,
  type ColumnMapping,
  type RegisterRow,
  type WorkDoc,
} from "../../core/admin/types";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InputField } from "../components/InputField";
import { Tag } from "../components/Tag";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { DATA_FILE_ACCEPT, FilePickButton } from "../teacher/FilePickButton";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import { ColumnMappingForm } from "./ColumnMappingForm";
import { StorageError, useAdmin } from "./useAdminStore";
import styles from "./ListScreen.module.css";

const FILTER_COLUMNS = ["결재유형", "연계유형", "공개구분", "처리상태"] as const;
type FilterColumn = (typeof FILTER_COLUMNS)[number];
const NO_FILTER: Record<FilterColumn, string> = {
  결재유형: "",
  연계유형: "",
  공개구분: "",
  처리상태: "",
};

const docHref = (id: string) => `#/admin/doc/${encodeURIComponent(id)}`;

export function docStatus(doc: WorkDoc | undefined): string {
  if (!doc) return "본문 없음";
  // An imported doc that was edited is un-reviewed and needs review like any other.
  if (doc.origin === "imported" && doc.reviewed) return "불러온 기안";
  if (doc.reviewed) return "검수 완료";
  return doc.body === null ? "본문 없음" : "본문 입력됨";
}

export function ListScreen() {
  const store = useAdmin();
  const { rows, docs } = store.snapshot;
  const [notice, setNotice] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [mapping, setMapping] = useState<{
    files: File[];
    header: string[];
    suggested: ColumnMapping;
  } | null>(null);

  // Clears the previous outcome, then shows the storage notice if the action could not be saved. File problems
  // arrive as messages, not errors; anything else thrown is a bug and is not disguised as a storage failure.
  const run = async (action: () => Promise<void>) => {
    setNotice(null);
    setProblems([]);
    try {
      await action();
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      setProblems([STORAGE_ERROR]);
    }
  };

  const importRegister = (files: File[], chosen?: ColumnMapping) =>
    run(async () => {
      const result = await store.importRegister(files, chosen);
      if (result.status === "needs-mapping") {
        setMapping({ files, header: result.header, suggested: result.suggested });
        return;
      }
      setMapping(null);
      if (result.status === "done") setNotice(result.message);
      setProblems(result.errors);
    });
  const importBodies = (files: File[]) =>
    run(async () => {
      const result = await store.importBodies(files);
      setNotice(result.message);
      setProblems(result.problems);
    });
  const importDataFile = (files: File[]) =>
    run(async () => setProblems(await store.importDataFile(files[0])));
  const openDoc = (load: () => Promise<string>) =>
    run(async () => {
      window.location.hash = docHref(await load());
    });
  const deleteDoc = (doc: WorkDoc) => {
    if (!window.confirm(`「${doc.title}」 작업 문서를 삭제합니다. 되돌릴 수 없습니다. 계속할까요?`))
      return;
    void run(() => store.deleteDoc(doc.id));
  };

  const summary = `목록 ${rows.length}건 · 선택 ${rows.filter((r) => r.selected).length}건 · 본문 입력 ${docs.filter((d) => d.body !== null).length}건 · 검수 완료 ${docs.filter((d) => d.reviewed).length}건`;
  const listed = useMemo(() => new Set(rows.map((r) => r.docNumber)), [rows]);
  const others = docs.filter((d) => d.docNumber === undefined || !listed.has(d.docNumber));

  return (
    <div className={styles.screen}>
      <section className={styles.actions}>
        <div className={styles.buttons}>
          <FilePickButton
            label="문서등록대장 CSV 불러오기"
            variant="primary"
            accept=".csv,text/csv"
            multiple
            onPick={(files) => void importRegister(files)}
          />
          <FilePickButton
            label="본문 파일 불러오기"
            variant="secondary"
            multiple
            onPick={(files) => void importBodies(files)}
          />
          <FilePickButton
            label="기존 데이터 파일 불러오기"
            variant="secondary"
            accept={DATA_FILE_ACCEPT}
            onPick={(files) => void importDataFile(files)}
          />
        </div>
        <p className={styles.hint}>
          K-에듀파인의 &apos;PC에 저장&apos;으로 받은 파일을 여러 개 한꺼번에 고를 수 있습니다. 본문
          파일(.odt)만 사용합니다.
        </p>
      </section>
      <ManualDocForm
        onInvalid={() => {
          setNotice(null);
          setProblems(["제목과 등록일자를 입력해 주세요."]);
        }}
        onAdd={(input) => openDoc(() => store.addManualDoc(input))}
      />
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <ErrorAlert errors={problems.map((message) => ({ message }))} />
      <p className={styles.summary}>{summary}</p>
      {mapping ? (
        <ColumnMappingForm
          header={mapping.header}
          suggested={mapping.suggested}
          onSubmit={(chosen) => void importRegister(mapping.files, chosen)}
          onCancel={() => setMapping(null)}
        />
      ) : (
        rows.length > 0 && (
          <RegisterTable
            rows={rows}
            docs={docs}
            rules={{
              sensitiveWords: store.snapshot.settings.sensitiveWords,
              picksPerGroup: ADMIN.picksPerGroup,
            }}
            onToggle={(docNumber, selected) =>
              void run(() => store.setSelected([docNumber], selected))
            }
            onOpen={(docNumber) => void openDoc(() => store.openRow(docNumber))}
            onDelete={deleteDoc}
          />
        )
      )}
      {others.length > 0 && <OtherDocs docs={others} onDelete={deleteDoc} />}
    </div>
  );
}

function ManualDocForm({
  onAdd,
  onInvalid,
}: {
  onAdd: (input: { title: string; producedOn: string }) => Promise<void>;
  onInvalid: () => void;
}) {
  const [title, setTitle] = useState("");
  const [producedOn, setProducedOn] = useState("");
  const add = () => {
    if (title.trim() === "" || producedOn === "") onInvalid();
    else void onAdd({ title, producedOn });
  };
  return (
    <Card title="기안 직접 추가">
      <div className={styles.manual}>
        <InputField label="제목" value={title} onChange={setTitle} className={styles.manualTitle} />
        <InputField label="등록일자" type="date" value={producedOn} onChange={setProducedOn} />
        <Button variant="secondary" onClick={add}>
          추가
        </Button>
      </div>
    </Card>
  );
}

interface RegisterTableProps {
  rows: RegisterRow[];
  docs: WorkDoc[];
  rules: SelectionRules;
  onToggle: (docNumber: string, selected: boolean) => void;
  onOpen: (docNumber: string) => void;
  /** Deletes a row's work doc only; the row stays in the list and goes back to 본문 없음. */
  onDelete: (doc: WorkDoc) => void;
}

function RegisterTable({ rows, docs, rules, onToggle, onOpen, onDelete }: RegisterTableProps) {
  const id = useId();
  const [filters, setFilters] = useState(NO_FILTER);
  const [onlySelected, setOnlySelected] = useState(false);
  const [page, setPage] = useState(1);

  const options = useMemo(
    () =>
      Object.fromEntries(
        FILTER_COLUMNS.map((c) => [
          c,
          [...new Set(rows.map((r) => r.cols[c]).filter((v) => v !== ""))].sort((a, b) =>
            a.localeCompare(b, "ko"),
          ),
        ]),
      ) as Record<FilterColumn, string[]>,
    [rows],
  );
  const docByNumber = useMemo(
    () =>
      new Map(docs.flatMap((d) => (d.docNumber === undefined ? [] : [[d.docNumber, d] as const]))),
    [docs],
  );
  const shown = rows.filter(
    (r) =>
      (!onlySelected || r.selected) &&
      FILTER_COLUMNS.every((c) => filters[c] === "" || r.cols[c] === filters[c]),
  );
  const pages = Math.max(1, Math.ceil(shown.length / ADMIN.pageSize));
  const current = Math.min(page, pages);
  const pageRows = shown.slice((current - 1) * ADMIN.pageSize, current * ADMIN.pageSize);

  return (
    <section className={styles.list}>
      <div className={styles.filters}>
        {FILTER_COLUMNS.map((c, i) => (
          <div key={c} className={styles.filter}>
            <label htmlFor={`${id}-${i}`} className={styles.label}>
              {c}
            </label>
            <select
              id={`${id}-${i}`}
              className={styles.select}
              value={filters[c]}
              onChange={(e) => {
                setFilters({ ...filters, [c]: e.target.value });
                setPage(1);
              }}
            >
              <option value="">전체</option>
              {options[c].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        ))}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={onlySelected}
            onChange={(e) => {
              setOnlySelected(e.target.checked);
              setPage(1);
            }}
          />
          선택한 기안만
        </label>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="문서등록대장 목록">
          <thead>
            <tr>
              <th scope="col">선택</th>
              {REGISTER_COLUMNS.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
              <th scope="col">표지</th>
              <th scope="col">상태</th>
              <th scope="col">
                <span className={styles.hidden}>삭제</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => {
              const doc = docByNumber.get(row.docNumber);
              return (
                <tr key={row.docNumber}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${row.title} 선택`}
                      checked={row.selected}
                      onChange={(e) => onToggle(row.docNumber, e.target.checked)}
                    />
                  </td>
                  {REGISTER_COLUMNS.map((c) => (
                    <td key={c} className={c === "제목" ? styles.titleCell : undefined}>
                      {c === "제목" ? (
                        <button
                          type="button"
                          className={styles.titleButton}
                          onClick={() => onOpen(row.docNumber)}
                        >
                          {row.title}
                        </button>
                      ) : (
                        row.cols[c]
                      )}
                    </td>
                  ))}
                  <td>
                    <span className={styles.flags}>
                      {rowFlags(row, rules).map((f) => (
                        <Tag key={f} className={styles.flag}>
                          {FLAG_LABELS[f]}
                        </Tag>
                      ))}
                    </span>
                  </td>
                  <td className={styles.status}>{docStatus(doc)}</td>
                  <td>
                    {doc && (
                      <Button
                        variant="ghost"
                        aria-label={`${row.title} 작업 문서 삭제`}
                        onClick={() => onDelete(doc)}
                      >
                        삭제
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={styles.pager}>
        <Button variant="ghost" disabled={current <= 1} onClick={() => setPage(current - 1)}>
          이전
        </Button>
        <span>{`${current} / ${pages}쪽`}</span>
        <Button variant="ghost" disabled={current >= pages} onClick={() => setPage(current + 1)}>
          다음
        </Button>
      </div>
    </section>
  );
}

function OtherDocs({ docs, onDelete }: { docs: WorkDoc[]; onDelete: (doc: WorkDoc) => void }) {
  return (
    <section className={styles.list}>
      <h2 className={styles.heading}>목록에 없는 기안</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="목록에 없는 기안">
          <thead>
            <tr>
              <th scope="col">제목</th>
              <th scope="col">상태</th>
              <th scope="col">
                <span className={styles.hidden}>삭제</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {docs.map((doc) => (
              <tr key={doc.id}>
                <td className={styles.titleCell}>
                  <a href={docHref(doc.id)}>{doc.title}</a>
                </td>
                <td className={styles.status}>{docStatus(doc)}</td>
                <td>
                  <Button variant="ghost" onClick={() => onDelete(doc)}>
                    삭제
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

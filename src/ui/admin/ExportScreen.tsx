import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { assembleDataFile, exportDocument, recheckPii } from "../../core/admin/exportDoc";
import type { WorkDoc } from "../../core/admin/types";
import { candidateKey } from "../../core/admin/workDoc";
import {
  embeddingMatches,
  encodeVector,
  formatDataVersion,
  parseDataFile,
} from "../../core/dataFile";
import { detectPii, type PiiCandidate } from "../../core/detect/pii";
import type { DocType, GianDocument } from "../../core/types";
import type { EmbedderClient, EmbedderState } from "../../ml/embedderClient";
import type { AdminSnapshot } from "../../storage/adminDb";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { useEmbedderState } from "../teacher/useEmbedderState";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import { CLEAR_CONFIRM, CLEARED, VERSION_PATTERN } from "./AdminSettingsScreen";
import type { Download } from "./download";
import { MASK_LABELS } from "./markLabels";
import { StorageError, useAdmin } from "./useAdminStore";
import styles from "./ExportScreen.module.css";

const MSG = {
  needInfo: "작업 설정에서 학교 이름과 데이터 버전을 입력해 주세요.",
  needTypes: "기안 유형을 하나 이상 만들어 주세요.",
  modelFailed: "검색 모델을 내려받지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.",
  changed: "내보내는 동안 기안이나 설정이 바뀌어 멈췄습니다. 다시 내보내 주세요.",
  done: "데이터 파일을 내려받았습니다. 원문이 이 PC에 남아 있으므로, 데이터 파일을 교내 공유 드라이브에 올린 뒤 작업 내용을 삭제해 주세요.",
};
const toReview = (doc: WorkDoc) => `#/admin/doc/${encodeURIComponent(doc.id)}`;
const toTemplate = (type: DocType) => `#/admin/types/${encodeURIComponent(type.id)}`;

type Exportable = { work: WorkDoc; doc: Omit<GianDocument, "vector"> };
export interface ExportChecks {
  infoOk: boolean;
  typesOk: boolean;
  reviewed: number;
  pending: number;
  failures: { work: WorkDoc; messages: string[] }[];
  exportable: Exportable[];
  pii: { work: WorkDoc; title: string; candidate: PiiCandidate }[];
  /** Hits in the doc types' templates. A template has no masks and no 개인정보 아님, so each is fixed in the template. */
  templatePii: { type: DocType; candidate: PiiCandidate }[];
  blocked: boolean;
}

/** The checks shown top to bottom; export is allowed only when none of them blocks. */
export function exportChecks({ docs, docTypes, settings }: AdminSnapshot): ExportChecks {
  const infoOk = settings.school.trim() !== "" && VERSION_PATTERN.test(settings.dataVersion);
  const typesOk = docTypes.length > 0;
  const typeIds = new Set(docTypes.map((t) => t.id));
  const reviewed = docs.filter((d) => d.reviewed);
  const failures: ExportChecks["failures"] = [];
  const exportable: Exportable[] = [];
  for (const work of reviewed) {
    const r = exportDocument(work, typeIds);
    if (r.ok) exportable.push({ work, doc: r.doc });
    else failures.push({ work, messages: r.messages });
  }
  // exportDocument does not look for personal information left after masking; every exported doc is checked here.
  const pii = exportable.flatMap(({ work, doc }) =>
    recheckPii(work, {
      title: doc.title,
      body: doc.body,
      fields: doc.fields,
      masks: doc.masks,
    }).map((candidate) => ({ work, title: doc.title, candidate })),
  );
  // The templates go into the file too, and a template built from a doc keeps whatever that doc left unmasked.
  const templatePii = docTypes.flatMap((type) =>
    detectPii(type.template).map((candidate) => ({ type, candidate })),
  );
  const blocked =
    !infoOk ||
    !typesOk ||
    reviewed.length === 0 ||
    failures.length > 0 ||
    pii.length > 0 ||
    templatePii.length > 0;
  return {
    infoOk,
    typesOk,
    reviewed: reviewed.length,
    pending: docs.length - reviewed.length,
    failures,
    exportable,
    pii,
    templatePii,
    blocked,
  };
}

class ModelFailed extends Error {}

/** Starts the model if it is not ready and resolves once it is; rejects with ModelFailed if loading fails. */
function whenReady(embedder: EmbedderClient): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const check = (s: EmbedderState) => {
      if (settled || (s.status !== "ready" && s.status !== "failed")) return;
      settled = true;
      unsubscribe();
      if (s.status === "ready") resolve();
      else reject(new ModelFailed());
    };
    const unsubscribe = embedder.subscribe(check);
    if (embedder.getState().status !== "ready") embedder.load();
    check(embedder.getState());
  });
}

/** Local time with its UTC offset, e.g. 2026-11-29T09:00:00+09:00. */
function localIso(d: Date): string {
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return `${date}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
}

type Phase =
  | { kind: "idle" }
  | { kind: "model" }
  | { kind: "vectors"; done: number; total: number }
  | { kind: "model-failed" }
  | { kind: "changed" }
  | { kind: "invalid"; messages: string[] }
  | { kind: "done" }
  | { kind: "cleared" };

/** True when what an export captured at its click is no longer what the store holds. */
function changedSince(at: AdminSnapshot, captured: Exportable[], now: AdminSnapshot): boolean {
  if (now.settings !== at.settings || now.docTypes !== at.docTypes) return true;
  // The store replaces a doc object on every save, so a reference check catches any edit, un-review or deletion.
  const current = exportChecks(now);
  return (
    current.blocked ||
    current.exportable.length !== captured.length ||
    current.exportable.some((e, i) => e.work !== captured[i].work)
  );
}

export function ExportScreen({
  embedder,
  download,
}: {
  embedder: EmbedderClient;
  download: Download;
}) {
  const store = useAdmin();
  const { snapshot } = store;
  const { settings } = snapshot;
  const checks = useMemo(() => exportChecks(snapshot), [snapshot]);
  const model = useEmbedderState(embedder);
  const percent = model.total > 0 ? Math.floor((model.loaded / model.total) * 100) : 0;
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const running = phase.kind === "model" || phase.kind === "vectors";
  // An export awaits the model for minutes; it must not download after the screen is gone or the data changed.
  const mounted = useRef(true);
  const latest = useRef(snapshot);
  useLayoutEffect(() => {
    latest.current = snapshot;
  }, [snapshot]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const guard = async (action: () => Promise<void>) => {
    setStorageFailed(false);
    setSaving(true);
    try {
      await action();
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      setStorageFailed(true);
    } finally {
      setSaving(false);
    }
  };
  // One save at a time: each 개인정보 아님 builds on the doc in the snapshot, so a second click must wait for the first.
  const clearPii = (work: WorkDoc, candidate: PiiCandidate) =>
    void guard(() =>
      store.saveDoc(
        { ...work, piiCleared: [...work.piiCleared, candidateKey(candidate)] },
        { reviewed: true },
      ),
    );
  const clearAll = () => {
    if (!window.confirm(CLEAR_CONFIRM)) return;
    void guard(async () => {
      await store.clearAll();
      setPhase({ kind: "cleared" });
    });
  };

  const runExport = async () => {
    if (checks.blocked || running) return;
    const { exportable } = checks;
    const at = snapshot;
    /** False (and the screen back to a clickable state) when this export must stop. */
    const stillValid = (): boolean => {
      if (!mounted.current) return false;
      if (changedSince(at, exportable, latest.current)) {
        setPhase({ kind: "changed" });
        return false;
      }
      return true;
    };
    const { school, dataVersion, importedEmbedding } = settings;
    const reuse = importedEmbedding !== undefined && embeddingMatches(importedEmbedding);
    const vectors = new Map<string, string>();
    const todo: Exportable[] = [];
    for (const e of exportable) {
      if (reuse && e.work.origin === "imported" && e.work.vector)
        vectors.set(e.doc.id, e.work.vector);
      else todo.push(e);
    }
    if (todo.length > 0) {
      try {
        setPhase({ kind: "model" });
        await whenReady(embedder);
        if (!stillValid()) return;
        setPhase({ kind: "vectors", done: 0, total: todo.length });
        // Only the masked title and body are sent to the model.
        const computed = await embedder.embedPassages(
          todo.map((e) => ({ title: e.doc.title, body: e.doc.body })),
          (done, total) => setPhase({ kind: "vectors", done, total }),
        );
        todo.forEach((e, i) => {
          if (computed[i]) vectors.set(e.doc.id, encodeVector(computed[i]));
        });
      } catch {
        if (mounted.current) setPhase({ kind: "model-failed" });
        return;
      }
      if (!stillValid()) return;
    }
    const file = assembleDataFile({
      school,
      dataVersion,
      createdAt: localIso(new Date()),
      docTypes: at.docTypes,
      documents: exportable.map((e) => ({ ...e.doc, vector: vectors.get(e.doc.id) ?? "" })),
    });
    const parsed = parseDataFile(JSON.parse(JSON.stringify(file)));
    if (!parsed.ok) {
      setPhase({ kind: "invalid", messages: [...new Set(parsed.errors.map((e) => e.message))] });
      return;
    }
    download(`gian-data-${dataVersion}.json`, JSON.stringify(file, null, 1) + "\n");
    setPhase({ kind: "done" });
  };

  return (
    <div className={styles.screen}>
      {storageFailed && <ErrorAlert errors={[{ message: STORAGE_ERROR }]} />}
      <Card title="데이터 파일 정보">
        {checks.infoOk ? (
          <p
            className={styles.text}
          >{`${settings.school} · ${formatDataVersion(settings.dataVersion)}`}</p>
        ) : (
          <p className={styles.problem}>
            <a href="#/admin/settings">{MSG.needInfo}</a>
          </p>
        )}
      </Card>
      <Card title="기안 유형">
        {checks.typesOk ? (
          <p className={styles.text}>{`기안 유형 ${snapshot.docTypes.length}개`}</p>
        ) : (
          <p className={styles.problem}>{MSG.needTypes}</p>
        )}
      </Card>
      <Card title="내보낼 기안">
        <p
          className={checks.reviewed === 0 ? styles.problem : styles.text}
        >{`내보낼 기안 ${checks.reviewed}건`}</p>
        {checks.pending > 0 && (
          <p className={styles.muted}>{`검수 대기 ${checks.pending}건은 내보내지 않습니다.`}</p>
        )}
      </Card>
      {checks.failures.length > 0 && (
        <Card title="문서별 오류">
          <ul className={styles.list}>
            {checks.failures.map(({ work, messages }) => (
              <li key={work.id} className={styles.item}>
                <ul className={styles.messages}>
                  {messages.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
                <a href={toReview(work)} className={styles.link}>
                  검수 화면으로
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {(checks.pii.length > 0 || checks.templatePii.length > 0) && (
        <Card title="개인정보 재검사">
          {checks.pii.length > 0 && (
            <p
              className={styles.problem}
            >{`가려진 뒤의 본문에 개인정보로 보이는 글자가 ${checks.pii.length}건 남아 있습니다. 건별로 확인해 주세요.`}</p>
          )}
          {checks.templatePii.length > 0 && (
            <p
              className={styles.problem}
            >{`기본 서식에 개인정보로 보이는 글자가 ${checks.templatePii.length}건 남아 있습니다. 서식에서 고쳐 주세요.`}</p>
          )}
          <ul className={styles.list}>
            {checks.pii.map(({ work, title, candidate }) => (
              <li key={`${work.id} ${candidateKey(candidate)}`} className={styles.item}>
                <span
                  className={styles.grow}
                >{`「${title}」 ${MASK_LABELS[candidate.category]}: ${candidate.text}`}</span>
                <Button
                  variant="secondary"
                  disabled={saving || running}
                  onClick={() => clearPii(work, candidate)}
                >
                  개인정보 아님
                </Button>
                <a href={toReview(work)} className={styles.link}>
                  검수 화면으로
                </a>
              </li>
            ))}
            {checks.templatePii.map(({ type, candidate }) => (
              <li key={`${type.id} ${candidateKey(candidate)}`} className={styles.item}>
                <span
                  className={styles.grow}
                >{`기본 서식 「${type.name}」 ${MASK_LABELS[candidate.category]}: ${candidate.text}`}</span>
                <a href={toTemplate(type)} className={styles.link}>
                  서식 화면으로
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="내보내기">
        <div className={styles.actions}>
          <Button disabled={checks.blocked || running || saving} onClick={() => void runExport()}>
            데이터 파일 내보내기
          </Button>
        </div>
        {phase.kind === "model" && (
          <p role="status" className={styles.text}>{`검색 모델을 내려받는 중 ${percent}%`}</p>
        )}
        {phase.kind === "vectors" && (
          <p role="status" className={styles.text}>{`벡터 계산 중 ${phase.done}/${phase.total}`}</p>
        )}
        {phase.kind === "model-failed" && (
          <div className={styles.fields}>
            <p role="alert" className={styles.problem}>
              {MSG.modelFailed}
            </p>
            <div>
              <Button
                variant="secondary"
                onClick={() => void runExport()}
                disabled={checks.blocked}
              >
                다시 시도
              </Button>
            </div>
          </div>
        )}
        {phase.kind === "changed" && (
          <p role="alert" className={styles.problem}>
            {MSG.changed}
          </p>
        )}
        {phase.kind === "invalid" && (
          <ErrorAlert errors={phase.messages.map((message) => ({ message }))} />
        )}
        {phase.kind === "done" && (
          <div className={styles.fields}>
            <p role="status" className={styles.notice}>
              {MSG.done}
            </p>
            <div>
              <Button variant="secondary" disabled={saving} onClick={clearAll}>
                작업 내용 모두 삭제
              </Button>
            </div>
          </div>
        )}
        {phase.kind === "cleared" && (
          <p role="status" className={styles.notice}>
            {CLEARED}
          </p>
        )}
      </Card>
    </div>
  );
}

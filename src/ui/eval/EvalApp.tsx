import { useEffect, useMemo, useState } from "react";
import fixtureCases from "../../../fixtures/eval/cases.json";
import { GENERATOR } from "../../config";
import { parseDataFile, type DataFileError } from "../../core/dataFile";
import { judge, type EvalCase, type EvalRow } from "../../core/evalMetrics";
import type { GianDocument } from "../../core/types";
import { probeGpu, type GpuProbe, type ProbeFailure } from "../../ml/capability";
import { createGeneratorClient, type GeneratorClient } from "../../ml/generatorClient";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { downloadText, type Download } from "../admin/download";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { DATA_FILE_ACCEPT, FilePickButton } from "../teacher/FilePickButton";
import { EvalTable } from "./EvalTable";
import { useEvalRun, type Job } from "./useEvalRun";
import styles from "./EvalApp.module.css";

const CASES = fixtureCases as EvalCase[];
const REASON: Record<ProbeFailure, string> = {
  "no-webgpu": "WebGPU 없음",
  "no-adapter": "어댑터 없음",
  "no-shader-f16": "shader-f16 없음",
  "small-limits": "버퍼 한도 부족",
};
const slowSeconds = GENERATOR.timeLimitMs / 1000;

export interface EvalAppProps {
  makeClient?: (modelId: string) => GeneratorClient;
  gpu?: GPU | undefined;
  now?: () => number;
  download?: Download;
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const defaultGpu =
  typeof navigator === "undefined" ? undefined : (navigator as Navigator & { gpu?: GPU }).gpu;

// Developer-only screen: the data file lives in memory only and is never written to the teacher database.
export function EvalApp({
  makeClient = createGeneratorClient,
  gpu = defaultGpu,
  now = () => performance.now(),
  download = downloadText,
}: EvalAppProps = {}) {
  const [docs, setDocs] = useState<GianDocument[] | null>(null);
  const [errors, setErrors] = useState<DataFileError[]>([]);
  const [probes, setProbes] = useState<Record<string, GpuProbe>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const evalRun = useEvalRun(makeClient, now);
  const { run, rowsByModel } = evalRun;

  useEffect(() => {
    let live = true;
    setProbes({});
    for (const id of GENERATOR.candidates)
      void probeGpu(gpu, id).then((p) => {
        if (live) setProbes((cur) => ({ ...cur, [id]: p }));
      });
    return () => {
      live = false;
    };
  }, [gpu]);

  const jobs = useMemo<Job[]>(() => {
    if (!docs) return [];
    const byId = new Map(docs.map((d) => [d.id, d]));
    return CASES.flatMap((c) => {
      const doc = byId.get(c.docId);
      return doc ? [{ c, doc }] : [];
    });
  }, [docs]);
  const skipped = docs ? CASES.length - jobs.length : 0;
  const caseById = useMemo(() => new Map(CASES.map((c) => [c.id, c])), []);

  const pick = async (files: File[]) => {
    let json: unknown;
    try {
      json = JSON.parse(await files[0].text());
    } catch {
      setDocs(null);
      setErrors([{ code: "not-json-object", path: "", message: "JSON 파일이 아닙니다" }]);
      return;
    }
    const result = parseDataFile(json);
    if (result.ok) {
      setDocs(result.data.documents);
      setErrors([]);
    } else {
      setDocs(null);
      setErrors(result.errors);
    }
  };

  const running = run.phase === "loading" || run.phase === "running";
  const rows: EvalRow[] = (selected && rowsByModel[selected]) || [];
  const verdict = judge(rows);
  const measuredModels = Object.entries(rowsByModel).filter(([, r]) => r.length > 0);
  const probe = selected ? probes[selected] : undefined;

  const save = () => {
    if (!selected) return;
    const body = {
      measuredAt: new Date().toISOString(),
      modelId: selected,
      adapter: probe?.ok ? probe.adapter : "",
      rows,
      verdict,
    };
    download(`gian-eval-${selected}-${localDate(new Date())}.json`, JSON.stringify(body, null, 2));
  };

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>자동 교체 품질 측정</h1>

      <Card title="데이터 파일">
        <div className={styles.row}>
          <FilePickButton
            label="데이터 파일 선택"
            variant="primary"
            accept={DATA_FILE_ACCEPT}
            onPick={(files) => void pick(files)}
            disabled={running}
          />
          {docs && (
            <span
              className={styles.text}
            >{`데이터 파일을 불러왔습니다 (기안 ${docs.length}건, 메모리에만 둡니다)`}</span>
          )}
        </div>
        {skipped > 0 && (
          <p className={styles.text}>{`이 데이터 파일에 없는 사례 ${skipped}건은 건너뜁니다`}</p>
        )}
        <ErrorAlert errors={errors} />
      </Card>

      <Card title="PC 사양">
        <ul className={styles.list}>
          {GENERATOR.candidates.map((id) => {
            const p = probes[id];
            return (
              <li key={id}>
                {`${id}: `}
                <span>
                  {!p ? "확인하는 중" : p.ok ? `사용 가능 · ${p.adapter}` : REASON[p.reason]}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="측정">
        <div className={styles.row} role="radiogroup" aria-label="후보 모델">
          {GENERATOR.candidates.map((id) => (
            <label key={id} className={styles.choice}>
              <input
                type="radio"
                name="candidate"
                value={id}
                checked={selected === id}
                disabled={running || !probes[id]?.ok}
                onChange={() => {
                  evalRun.select(id);
                  setSelected(id);
                }}
              />
              {id}
            </label>
          ))}
        </div>
        <div className={styles.row}>
          <Button
            disabled={running || !selected || jobs.length === 0}
            onClick={() => selected && evalRun.start(selected, jobs)}
          >
            측정 시작
          </Button>
          {running && (
            <Button variant="secondary" onClick={evalRun.stop}>
              중지
            </Button>
          )}
          {run.phase === "loading" && (
            <span
              className={styles.text}
              role="status"
            >{`모델 불러오는 중 ${Math.round(run.progress * 100)}%`}</span>
          )}
          {run.phase === "running" && (
            <span
              className={styles.text}
              role="status"
            >{`사례 ${run.index}/${run.total} 측정 중`}</span>
          )}
          {run.phase === "failed" && (
            <span className={styles.text} role="alert">
              실행 실패
            </span>
          )}
        </div>
      </Card>

      {rows.length > 0 && (
        <Card
          title="사례별 결과"
          actions={
            <Button variant="secondary" onClick={save}>
              결과 내려받기
            </Button>
          }
        >
          <EvalTable
            rows={rows}
            cases={caseById}
            onWrong={(caseId, editId, wrong) =>
              selected && evalRun.setWrong(selected, caseId, editId, wrong)
            }
          />
          <div className={styles.verdict}>
            <span>{`사례 ${verdict.cases}건(20건 이상) · 잘못 바뀐 표현 ${verdict.wrong}건(0건) · 과거 주제 표현 ${verdict.leftoverBefore} → ${verdict.leftoverAfter}(줄어야 함) · ${slowSeconds}초 초과 ${verdict.slowCases}건(0건)`}</span>
            <span
              data-testid="verdict"
              className={`${styles.badge} ${verdict.pass ? styles.pass : styles.fail}`}
            >
              {verdict.pass ? "통과" : "미통과"}
            </span>
          </div>
        </Card>
      )}

      {measuredModels.length > 0 && (
        <Card title="모델별 결과">
          <table className={styles.summary} aria-label="모델별 결과">
            <thead>
              <tr>
                <th scope="col">모델</th>
                <th scope="col">사례</th>
                <th scope="col">잘못 바뀐 표현</th>
                <th scope="col">과거 주제 표현</th>
                <th scope="col">{`${slowSeconds}초 초과`}</th>
                <th scope="col">판정</th>
              </tr>
            </thead>
            <tbody>
              {measuredModels.map(([id, r]) => {
                const v = judge(r);
                return (
                  <tr key={id}>
                    <th scope="row">{id}</th>
                    <td>{v.cases}</td>
                    <td>{v.wrong}</td>
                    <td>{`${v.leftoverBefore} → ${v.leftoverAfter}`}</td>
                    <td>{v.slowCases}</td>
                    <td>{v.pass ? "통과" : "미통과"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </main>
  );
}

export default EvalApp;

import { useState } from "react";
import { formatDataVersion } from "../../core/dataFile";
import type { EmbedderClient } from "../../ml/embedderClient";
import { exportUsage } from "../../storage/teacherDb";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { DATA_FILE_ACCEPT, FilePickButton } from "./FilePickButton";
import { GeneratorCard } from "./GeneratorCard";
import type { GeneratorView } from "./useGenerator";
import { useEmbedderState } from "./useEmbedderState";
import type { AppData } from "./useDataFile";
import styles from "./SettingsScreen.module.css";

const pad = (n: number) => String(n).padStart(2, "0");

async function downloadUsage() {
  const events = await exportUsage();
  const d = new Date();
  const name = `gian-usage-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(events, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function SettingsScreen({
  data,
  embedder,
  generator,
  onReplace,
}: {
  data: AppData;
  embedder: EmbedderClient;
  generator: GeneratorView;
  onReplace: (file: File) => void;
}) {
  const { meta } = data.loaded;
  const model = useEmbedderState(embedder);
  const percent = model.total > 0 ? Math.floor((model.loaded / model.total) * 100) : 0;
  const [exportFailed, setExportFailed] = useState(false);
  const exportUsageFile = () => {
    setExportFailed(false);
    downloadUsage().catch(() => setExportFailed(true));
  };
  return (
    <main className={styles.screen}>
      <a href="#/" className={styles.back}>
        기안 작성 화면으로
      </a>
      <Card title="데이터 파일">
        <dl className={styles.info}>
          <dt>학교</dt>
          <dd>{meta.school}</dd>
          <dt>버전</dt>
          <dd>{formatDataVersion(meta.dataVersion)}</dd>
          <dt>기안 수</dt>
          <dd>{meta.docCount}건</dd>
        </dl>
        <div>
          <FilePickButton
            label="데이터 파일 교체"
            variant="secondary"
            accept={DATA_FILE_ACCEPT}
            onPick={(files) => onReplace(files[0])}
          />
        </div>
      </Card>
      <Card title="의미 검색 모델">
        {!data.vectorsUsable && (
          <p className={styles.text}>데이터 파일을 새 버전으로 교체해 주세요</p>
        )}
        {data.vectorsUsable && model.status === "idle" && (
          <p className={styles.text}>의미 검색 모델을 내려받기 전입니다</p>
        )}
        {data.vectorsUsable && model.status === "loading" && (
          <p className={styles.text}>{`의미 검색 모델 내려받는 중 ${percent}%`}</p>
        )}
        {data.vectorsUsable && model.status === "ready" && (
          <p className={styles.text}>의미 검색 모델 준비됨</p>
        )}
        {data.vectorsUsable && model.status === "failed" && (
          <>
            <p className={styles.text}>의미 검색 모델을 내려받지 못했습니다</p>
            <div>
              <Button variant="secondary" onClick={() => embedder.load()}>
                다시 시도
              </Button>
            </div>
          </>
        )}
      </Card>
      <GeneratorCard generator={generator} />
      <Card title="사용 기록">
        <p className={styles.text}>
          검색과 복사 횟수 같은 사용 기록은 이 컴퓨터에만 저장되며, 요청 내용이나 초안 내용은
          포함되지 않습니다.
        </p>
        <div>
          <Button variant="secondary" onClick={exportUsageFile}>
            사용 기록 내보내기
          </Button>
        </div>
        {exportFailed && (
          <p role="alert" className={styles.error}>
            사용 기록을 내보내지 못했습니다.
          </p>
        )}
      </Card>
    </main>
  );
}

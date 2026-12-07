import type { DataFileError } from "../../core/dataFile";
import { Card } from "../components/Card";
import { ErrorAlert } from "./ErrorAlert";
import { DATA_FILE_ACCEPT, FilePickButton } from "./FilePickButton";
import styles from "./SetupScreen.module.css";

export function SetupScreen({
  errors,
  onPick,
}: {
  errors: DataFileError[];
  onPick: (file: File) => void;
}) {
  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>기안 작성 도우미</h1>
      <Card title="처음 사용하시나요?">
        <p className={styles.text}>
          교내 공유 드라이브에서 받은 기안 데이터 파일을 선택해 주세요. 한 번 불러오면 이 컴퓨터에
          저장되어 다음부터는 바로 사용할 수 있습니다.
        </p>
        <p className={styles.text}>
          선택한 파일은 인터넷으로 전송되지 않고 이 컴퓨터 안에서만 사용됩니다.
        </p>
        <ErrorAlert errors={errors} />
        <div>
          <FilePickButton
            label="데이터 파일 선택"
            variant="primary"
            accept={DATA_FILE_ACCEPT}
            onPick={(files) => onPick(files[0])}
          />
        </div>
      </Card>
    </main>
  );
}

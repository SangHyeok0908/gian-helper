import { formatDataVersion } from "../../core/dataFile";
import { Tag } from "../components/Tag";
import { DATA_FILE_ACCEPT, FilePickButton } from "./FilePickButton";
import type { AppData } from "./useDataFile";
import styles from "./TopBar.module.css";

export function TopBar({ data, onReplace }: { data: AppData; onReplace: (file: File) => void }) {
  const { meta } = data.loaded;
  return (
    <header className={styles.bar}>
      <div className={styles.name}>
        <h1 className={styles.service}>
          <a href="#/">기안 작성 도우미</a>
        </h1>
        <span className={styles.school}>{meta.school}</span>
      </div>
      <div className={styles.status}>
        {!data.vectorsUsable && (
          <span className={styles.notice}>데이터 파일을 새 버전으로 교체해 주세요</span>
        )}
        <Tag>{`${formatDataVersion(meta.dataVersion)} · 기안 ${meta.docCount}건`}</Tag>
        <FilePickButton
          label="데이터 파일 교체"
          accept={DATA_FILE_ACCEPT}
          onPick={(files) => onReplace(files[0])}
        />
        <a href="#/settings" className={styles.link}>
          설정
        </a>
      </div>
    </header>
  );
}

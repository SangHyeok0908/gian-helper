import { useId, useState } from "react";
import { defaultAdminSettings } from "../../storage/adminDb";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InputField } from "../components/InputField";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import { StorageError, useAdmin } from "./useAdminStore";
import styles from "./AdminSettingsScreen.module.css";

export const VERSION_PATTERN = /^\d{4}-\d{2}$/;
/** The confirm text before 작업 내용 모두 삭제, and the notice after it (also used by the export screen). */
export const CLEAR_CONFIRM = "작업 내용을 모두 삭제합니다. 가려지지 않은 원문, 이름 목록, 목록, 기본 서식이 이 PC에서 지워지며 되돌릴 수 없습니다.";
export const CLEARED = "작업 내용을 모두 삭제했습니다.";
const MSG = {
  badVersion: "데이터 버전은 2026-11처럼 연도와 월로 입력해 주세요.",
  saved: "저장했습니다.",
  cleared: CLEARED,
  reapplied: "처음 선택 규칙으로 다시 정했습니다.",
  confirmReapply: "모든 행의 선택을 처음 선택 규칙으로 다시 정합니다. 직접 바꾼 선택은 사라집니다.",
};

/** One entry per line: trimmed, blanks dropped, repeats dropped (first one stays). */
export const parseLines = (text: string): string[] => [...new Set(text.split("\n").map((l) => l.trim()).filter((l) => l !== ""))];

export function AdminSettingsScreen() {
  const store = useAdmin();
  const { settings } = store.snapshot;
  const [school, setSchool] = useState(settings.school);
  const [version, setVersion] = useState(settings.dataVersion);
  const [names, setNames] = useState(settings.names.join("\n"));
  const [words, setWords] = useState(settings.sensitiveWords.join("\n"));
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const namesId = useId();
  const wordsId = useId();

  const run = async (done: string, action: () => Promise<void>) => {
    setNotice(null);
    setProblem(null);
    try {
      await action();
      setNotice(done);
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      setProblem(STORAGE_ERROR);
    }
  };

  const saveInfo = () => {
    if (!VERSION_PATTERN.test(version.trim())) {
      setNotice(null);
      setProblem(MSG.badVersion);
      return;
    }
    void run(MSG.saved, () => store.saveSettings({ school: school.trim(), dataVersion: version.trim() }));
  };
  const reapply = () => {
    if (window.confirm(MSG.confirmReapply)) void run(MSG.reapplied, () => store.reapplySelection());
  };
  const clearAll = () => {
    if (!window.confirm(CLEAR_CONFIRM)) return;
    void run(MSG.cleared, async () => {
      await store.clearAll();
      // The store is back to its defaults; show those, so a later 저장 does not store an empty list.
      const fresh = defaultAdminSettings();
      setSchool(fresh.school); setVersion(fresh.dataVersion); setNames(fresh.names.join("\n")); setWords(fresh.sensitiveWords.join("\n"));
    });
  };

  return (
    <div className={styles.screen}>
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      {problem && <ErrorAlert errors={[{ message: problem }]} />}
      <Card title="데이터 파일 정보">
        <div className={styles.row}>
          <InputField label="학교 이름" value={school} onChange={setSchool} className={styles.grow} />
          <InputField label="데이터 버전" value={version} onChange={setVersion} hint="예: 2026-11" />
          <Button variant="secondary" onClick={saveInfo}>저장</Button>
        </div>
      </Card>
      <Card title="이름 목록">
        <div className={styles.fields}>
          <label htmlFor={namesId} className={styles.label}>이름 목록</label>
          <p className={styles.text}>교직원과 강사의 이름을 한 줄에 하나씩 붙여 넣어 주세요. 이 PC의 관리자용 저장소에만 보관합니다.</p>
          <textarea id={namesId} className={styles.textarea} value={names} onChange={(e) => setNames(e.target.value)} />
          <div className={styles.buttons}>
            <Button variant="secondary" onClick={() => void run(MSG.saved, () => store.saveSettings({ names: parseLines(names) }))}>저장</Button>
          </div>
        </div>
      </Card>
      <Card title="민감한 업무 영역의 단어">
        <div className={styles.fields}>
          <label htmlFor={wordsId} className={styles.label}>민감한 업무 영역의 단어</label>
          <p className={styles.text}>한 줄에 하나씩 적어 주세요. 저장하면 목록의 표지가 다시 계산됩니다.</p>
          <textarea id={wordsId} className={styles.textarea} value={words} onChange={(e) => setWords(e.target.value)} />
          <div className={styles.buttons}>
            <Button variant="secondary" onClick={() => void run(MSG.saved, () => store.saveSettings({ sensitiveWords: parseLines(words) }))}>저장</Button>
            <Button variant="ghost" onClick={reapply}>처음 선택 다시 적용</Button>
          </div>
        </div>
      </Card>
      <Card title="작업 내용 삭제">
        <div className={styles.fields}>
          <p className={styles.text}>목록, 작업 문서, 이름 목록, 기본 서식을 이 PC에서 모두 지웁니다. 선생님용 화면의 데이터는 지워지지 않습니다.</p>
          <div className={styles.buttons}>
            <Button variant="secondary" onClick={clearAll}>작업 내용 모두 삭제</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

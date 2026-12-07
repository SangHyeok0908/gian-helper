import { useId } from "react";
import { summarize, type Finding } from "../../core/review";
import type { AppliedEdit } from "../../core/edits";
import type { Draft } from "../../core/types";
import { SENGPT_URL } from "../../config";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Tag } from "../components/Tag";
import { DraftEditor } from "./DraftEditor";
import type { AutoStatus } from "./useWriteSession";
import styles from "./DraftCard.module.css";

export interface DraftCardProps {
  draft: Draft;
  findings: Finding[];
  recheckTables: number[];
  notice: string | null;
  feedbackSent: boolean;
  auto?: { status: AutoStatus; applied: AppliedEdit[] };
  onStopAuto?(): void;
  onRevertAuto?(id: number): void;
  onChange(next: Draft): void;
  onCopyBody(): void;
  onCopyPrompt(): void;
  onFeedback(helpful: boolean): void;
}

const AUTO_LINES: Partial<Record<AutoStatus, string>> = {
  "waiting-engine": "초안 보조 모델을 준비하는 중입니다",
  running: "과거 주제가 남은 표현을 찾는 중입니다",
  none: "자동으로 바꿀 표현을 찾지 못했습니다",
  stopped: "자동 교체를 중지했습니다",
};
const AUTO_OFF = { status: "off" as const, applied: [] };

export function DraftCard({
  draft,
  findings,
  recheckTables,
  notice,
  feedbackSent,
  auto = AUTO_OFF,
  onStopAuto,
  onRevertAuto,
  onChange,
  onCopyBody,
  onCopyPrompt,
  onFeedback,
}: DraftCardProps) {
  const { missing, leftover } = summarize(findings);
  const generated = auto.status === "done" && auto.applied.length > 0;
  const autoLine = AUTO_LINES[auto.status];
  const autoTitleId = useId();
  return (
    <Card
      step={5}
      title={
        <>
          초안{generated ? <Tag tone="success">이 PC에서 자동 생성</Tag> : <Tag>치환 초안</Tag>}
          <span className={styles.summary}>{`미입력 ${missing}곳 · 과거 값 ${leftover}곳`}</span>
        </>
      }
      actions={
        <div className={styles.actions}>
          <Button variant="secondary" className={styles.small} onClick={onCopyPrompt}>
            senGPT용 프롬프트 복사
          </Button>
          <Button className={styles.small} onClick={onCopyBody}>
            본문 복사
          </Button>
        </div>
      }
    >
      {autoLine && (
        <div className={styles.autoRow}>
          <p role="status" className={styles.notice}>
            {autoLine}
          </p>
          {auto.status === "running" && (
            <Button variant="ghost" className={styles.small} onClick={onStopAuto}>
              중지
            </Button>
          )}
        </div>
      )}
      <DraftEditor
        draft={draft}
        findings={findings}
        recheckTables={recheckTables}
        onChange={onChange}
      />
      {generated && (
        <div className={styles.autoEdits}>
          <p id={autoTitleId} className={styles.autoTitle}>
            자동으로 바꾼 표현
          </p>
          <ul aria-labelledby={autoTitleId} className={styles.autoList}>
            {auto.applied.map((e) => (
              <li key={e.id} className={styles.autoItem}>
                <span className={styles.autoEdit}>{`${e.find} → ${e.replace}`}</span>
                <Button
                  variant="ghost"
                  className={styles.small}
                  onClick={() => onRevertAuto?.(e.id)}
                >
                  되돌리기
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {notice && (
        <div className={styles.noticeRow}>
          <p role="status" className={styles.notice}>
            {notice}
          </p>
          {SENGPT_URL !== "" && (
            <a href={SENGPT_URL} target="_blank" rel="noopener noreferrer">
              senGPT 열기
            </a>
          )}
        </div>
      )}
      <div className={styles.feedback}>
        {feedbackSent ? (
          <span className={styles.question}>의견을 기록했습니다</span>
        ) : (
          <>
            <span className={styles.question}>이 초안이 도움이 되었나요?</span>
            <Button variant="ghost" className={styles.small} onClick={() => onFeedback(true)}>
              도움이 됨
            </Button>
            <Button variant="ghost" className={styles.small} onClick={() => onFeedback(false)}>
              아쉬움
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

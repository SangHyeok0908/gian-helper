import { summarize, type Finding } from "../../core/review";
import type { Draft } from "../../core/types";
import { SENGPT_URL } from "../../config";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Tag } from "../components/Tag";
import { DraftEditor } from "./DraftEditor";
import styles from "./DraftCard.module.css";

export interface DraftCardProps {
  draft: Draft; findings: Finding[]; recheckTables: number[]; notice: string | null; feedbackSent: boolean;
  onChange(next: Draft): void; onCopyBody(): void; onCopyPrompt(): void; onFeedback(helpful: boolean): void;
}

export function DraftCard({ draft, findings, recheckTables, notice, feedbackSent, onChange, onCopyBody, onCopyPrompt, onFeedback }: DraftCardProps) {
  const { missing, leftover } = summarize(findings);
  return (
    <Card step={5} title={<>초안<Tag>치환 초안</Tag><span className={styles.summary}>{`미입력 ${missing}곳 · 과거 값 ${leftover}곳`}</span></>}
      actions={
        <div className={styles.actions}>
          <Button variant="secondary" className={styles.small} onClick={onCopyPrompt}>senGPT용 프롬프트 복사</Button>
          <Button className={styles.small} onClick={onCopyBody}>본문 복사</Button>
        </div>
      }>
      <DraftEditor draft={draft} findings={findings} recheckTables={recheckTables} onChange={onChange} />
      {notice && (
        <div className={styles.noticeRow}>
          <p role="status" className={styles.notice}>{notice}</p>
          {SENGPT_URL !== "" && <a href={SENGPT_URL} target="_blank" rel="noopener noreferrer">senGPT 열기</a>}
        </div>
      )}
      <div className={styles.feedback}>
        {feedbackSent ? (
          <span className={styles.question}>의견을 기록했습니다</span>
        ) : (
          <>
            <span className={styles.question}>이 초안이 도움이 되었나요?</span>
            <Button variant="ghost" className={styles.small} onClick={() => onFeedback(true)}>도움이 됨</Button>
            <Button variant="ghost" className={styles.small} onClick={() => onFeedback(false)}>아쉬움</Button>
          </>
        )}
      </div>
    </Card>
  );
}

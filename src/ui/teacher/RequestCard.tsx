import { normalize } from "../../core/search/keyword";
import type { EmbedderState } from "../../ml/embedderClient";
import type { SearchOutcome } from "../../core/search/rank";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { SearchField } from "../components/SearchField";
import styles from "./RequestCard.module.css";

export interface RequestCardProps {
  query: string;
  outcome: SearchOutcome | null;
  embedderState: EmbedderState;
  onQueryChange(q: string): void;
  onSearch(): void;
}

export function RequestCard({
  query,
  outcome,
  embedderState,
  onQueryChange,
  onSearch,
}: RequestCardProps) {
  const downloading = embedderState.status === "loading";
  const percent =
    embedderState.total > 0
      ? Math.min(100, Math.round((embedderState.loaded / embedderState.total) * 100))
      : 0;
  return (
    <Card step={1} title="어떤 기안을 작성하시나요?">
      <div className={styles.row}>
        <SearchField
          className={styles.search}
          value={query}
          onChange={onQueryChange}
          onSubmit={onSearch}
        />
        <Button disabled={normalize(query) === ""} onClick={onSearch}>
          검색
        </Button>
      </div>
      <p className={styles.hint}>예: 강사 수당 지급 품의, 진로 특강 결과 보고</p>
      {/* Download progress shows from first setup on, whether or not a search has run yet. */}
      {(outcome?.mode === "keyword" || downloading) && (
        <p className={styles.status}>
          {[
            outcome?.mode === "keyword" && "키워드 검색 사용 중",
            downloading && `의미 검색 준비 중 (${percent}%)`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </Card>
  );
}

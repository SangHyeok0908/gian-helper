import type { EmbedderClient } from "../../ml/embedderClient";
import { GeneratorOffer } from "./GeneratorOffer";
import type { GeneratorView } from "./useGenerator";
import { ChangeInputs } from "./ChangeInputs";
import { DraftCard } from "./DraftCard";
import { RequestCard } from "./RequestCard";
import { ResultList } from "./ResultList";
import { SourceView } from "./SourceView";
import type { AppData } from "./useDataFile";
import { useEmbedderState } from "./useEmbedderState";
import { useWriteSession } from "./useWriteSession";
import styles from "./WriteScreen.module.css";

export function WriteScreen({
  data,
  embedder,
  generator,
  now,
}: {
  data: AppData;
  embedder: EmbedderClient;
  generator?: GeneratorView;
  now?: () => Date;
}) {
  const session = useWriteSession(data, embedder, now, generator);
  const embedderState = useEmbedderState(embedder);
  const { selected } = session;
  const content =
    selected === null ? null : selected.kind === "doc" ? selected.doc : selected.type.template;

  return (
    <main className={styles.screen}>
      {generator && <GeneratorOffer generator={generator} />}
      <RequestCard
        query={session.query}
        outcome={session.outcome}
        embedderState={embedderState}
        onQueryChange={session.setQuery}
        onSearch={() => void session.search()}
      />
      {session.outcome && (
        <div className={styles.columns}>
          <ResultList
            outcome={session.outcome}
            documents={data.loaded.documents}
            docTypes={data.loaded.docTypes}
            selectedId={
              selected === null
                ? null
                : selected.kind === "doc"
                  ? selected.doc.id
                  : `template:${selected.type.id}`
            }
            pickedType={session.pickedType}
            typeDocs={session.typeDocs}
            onSelect={session.select}
            onPickType={session.pickType}
            onSelectTemplate={session.selectTemplate}
          />
          <SourceView selected={selected} />
        </div>
      )}
      {session.outcome && (
        <ChangeInputs
          key={session.selectionKey}
          fields={content?.fields ?? []}
          hasBody={content?.body != null}
          hasSelection={selected !== null}
          fromTemplate={selected?.kind === "template"}
          values={session.values}
          subjectConfirmed={session.subjectConfirmed}
          schoolYear={session.schoolYear}
          onValueChange={session.setValue}
          onConfirmSubject={session.confirmSubject}
          onSchoolYearChange={session.setSchoolYear}
          onMakeDraft={session.makeDraft}
        />
      )}
      {session.draft && (
        <DraftCard
          draft={session.draft}
          findings={session.findings}
          recheckTables={session.recheckTables}
          notice={session.notice}
          feedbackSent={session.feedbackSent}
          auto={session.auto}
          onStopAuto={session.stopAuto}
          onRevertAuto={session.revertAuto}
          onChange={session.editDraft}
          onCopyBody={() => void session.copyBody()}
          onCopyPrompt={() => void session.copyPrompt()}
          onFeedback={session.sendFeedback}
        />
      )}
    </main>
  );
}

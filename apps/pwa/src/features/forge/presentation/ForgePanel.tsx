import { t } from "../../../shared/i18n/index.ts";
import { useForgePanel } from "../application/use-forge-panel.ts";
import type { ForgeSessionRef } from "../application/ports.ts";
import { formatForgeTime } from "../domain/status.ts";
import { ForgeLinkedView } from "./ForgeLinkedView.tsx";
import { ForgeTraceSheet } from "./ForgeTraceSheet.tsx";
import { ForgeUnlinkedView } from "./ForgeUnlinkedView.tsx";

/** EPIC-P37 / ADR-0056: GitLab im Session-Kontext (read-only + bestätigte Aktionen). */
export function ForgePanel({
  session,
  onOpenSession,
}: {
  session: ForgeSessionRef;
  onOpenSession: (id: string) => void;
}) {
  const {
    overview, error, linkUrl, setLinkUrl, jobsOf, jobs, threads, threadsTruncated, trace, setTrace, issues,
    finding, setFinding, findingSource, previewPrompt, setPreviewPrompt, sendBusy, sendError, note, plan, setPlan,
    mrTitle, setMrTitle, mrDescription, setMrDescription, mrBusy, mrResult, operations,
    link, unlink, loadJobs, openTrace, loadThreads, loadIssues, startFromIssue, preparePreview, sendFeedback,
    prepareMr, createMr, intoComposer, loadOperations, asJobFinding, asThreadFinding,
  } = useForgePanel(session, onOpenSession);

  return (
    <div class="forge-panel">
      {error && <div class="fp-warn">{error}</div>}
      {overview?.staleError === null && overview?.cachedAt && (
        <div class="dim fp-cached">{t("app.data_from")} {formatForgeTime(overview.cachedAt)}</div>
      )}

      {!overview?.link ? (
        <ForgeUnlinkedView
          linkUrl={linkUrl}
          issues={issues}
          onLinkUrl={setLinkUrl}
          onLink={() => void link()}
          onLoadIssues={() => void loadIssues()}
          onStartFromIssue={(issue) => void startFromIssue(issue)}
        />
      ) : (
        <ForgeLinkedView
          overview={overview}
          mr={overview.mr}
          jobsOf={jobsOf}
          jobs={jobs}
          threads={threads}
          threadsTruncated={threadsTruncated}
          finding={finding}
          findingSource={findingSource}
          previewPrompt={previewPrompt}
          sendBusy={sendBusy}
          sendError={sendError}
          note={note}
          plan={plan}
          mrTitle={mrTitle}
          mrDescription={mrDescription}
          mrBusy={mrBusy}
          mrResult={mrResult}
          operations={operations}
          onUnlink={() => void unlink()}
          onLoadJobs={(id) => void loadJobs(id)}
          onOpenTrace={(job) => void openTrace(job)}
          onAsJobFinding={asJobFinding}
          onLoadThreads={() => void loadThreads()}
          onAsThreadFinding={asThreadFinding}
          onFindingChange={setFinding}
          onPreparePreview={() => void preparePreview()}
          onIntoComposer={intoComposer}
          onCancelPreview={() => setPreviewPrompt(null)}
          onSendFeedback={() => void sendFeedback()}
          onPrepareMr={() => void prepareMr()}
          onCancelPlan={() => setPlan(null)}
          onMrTitle={setMrTitle}
          onMrDescription={setMrDescription}
          onCreateMr={() => void createMr()}
          onLoadOperations={loadOperations}
        />
      )}

      {trace !== null && <ForgeTraceSheet trace={trace} onClose={() => setTrace(null)} />}
    </div>
  );
}

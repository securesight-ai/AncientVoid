import { t } from "../../../shared/i18n/index.ts";
import type {
  DraftMrPlan,
  ForgeJobSummary,
  ForgeMrSummary,
  ForgeOperation,
  ForgeOverview,
  ForgePipelineSummary,
  ForgeThread,
} from "../application/ports.ts";
import { shortSha, statusClass, statusLabel } from "../domain/status.ts";
import { tForge } from "../i18n.ts";

export function ForgeLinkedView(props: {
  overview: ForgeOverview;
  mr: ForgeMrSummary | null;
  jobsOf: number | null;
  jobs: ForgeJobSummary[] | null;
  threads: ForgeThread[] | null;
  threadsTruncated: boolean;
  finding: string;
  findingSource: { pipelineId?: number; jobId?: number; threadId?: string };
  previewPrompt: string | null;
  sendBusy: boolean;
  sendError: string | null;
  note: string | null;
  plan: DraftMrPlan | null;
  mrTitle: string;
  mrDescription: string;
  mrBusy: boolean;
  mrResult: string | null;
  operations: ForgeOperation[] | null;
  onUnlink: () => void;
  onLoadJobs: (pipelineId: number) => void;
  onOpenTrace: (job: ForgeJobSummary) => void;
  onAsJobFinding: (pipelineId: number, job: ForgeJobSummary) => void;
  onLoadThreads: () => void;
  onAsThreadFinding: (th: ForgeThread) => void;
  onFindingChange: (value: string) => void;
  onPreparePreview: () => void;
  onIntoComposer: () => void;
  onCancelPreview: () => void;
  onSendFeedback: () => void;
  onPrepareMr: () => void;
  onCancelPlan: () => void;
  onMrTitle: (value: string) => void;
  onMrDescription: (value: string) => void;
  onCreateMr: () => void;
  onLoadOperations: () => void;
}) {
  const {
    overview, mr, jobsOf, jobs, threads, threadsTruncated, finding, findingSource,
    previewPrompt, sendBusy, sendError, note, plan, mrTitle, mrDescription, mrBusy, mrResult, operations,
  } = props;

  return (
    <>
      <section class="fp-section">
        <div class="fp-mr-head">
          <span class={`fp-chip ${mr?.state === "opened" ? "fp-run" : "fp-neutral"}`}>{mr?.state ?? "?"}</span>
          {mr?.draft && <span class="fp-chip fp-neutral">{tForge("forge.draft")}</span>}
          <a href={mr?.webUrl} target="_blank" rel="noreferrer noopener" class="fp-mr-title">
            {mr?.title ?? "MR"} <span class="dim mono">!{overview.link!.mr.mrIid}</span>
          </a>
          <button class="fp-btn small" onClick={() => void props.onUnlink()}>{tForge("forge.resolve")}</button>
        </div>
        <div class="fp-meta mono">
          {mr?.sourceBranch} → {mr?.targetBranch} {tForge("forge.mr_head")} {shortSha(mr?.sha ?? null)}
          {overview.shaDrift && <span class="fp-fail-text"> {tForge("forge.mr_new_commits")}</span>}
        </div>
        <div class="fp-meta dim mono">
          {tForge("forge.session_colon")} {overview.sessionBranch ?? "?"}@{shortSha(overview.sessionHead)}{" "}
          {overview.sessionHead && mr?.sha && overview.sessionHead !== mr.sha ? "(weicht vom MR-Head ab)" : ""}
        </div>
      </section>

      <section class="fp-section">
        <h3>{tForge("forge.pipelines")}</h3>
        {overview.pipelines.length === 0 ? (
          <div class="dim">{tForge("forge.no_pipelines")}</div>
        ) : (
          <ul class="fp-pipeline-list">
            {overview.pipelines.map((p: ForgePipelineSummary) => (
              <li key={p.id} class={jobsOf === p.id ? "open" : ""}>
                <button class="fp-pipeline-row" onClick={() => void props.onLoadJobs(p.id)}>
                  <span class={`fp-chip ${statusClass(p.status)}`}>{statusLabel(p.status)}</span>
                  <span class="mono">#{p.id}</span>
                  <span class="dim">{shortSha(p.sha)} · {p.ref}</span>
                </button>
                {jobsOf === p.id && (
                  <div class="fp-jobs">
                    {jobs === null ? (
                      <div class="dim">{t("common.loading_dots")}</div>
                    ) : (
                      jobs.map((j) => (
                        <div key={j.id} class="fp-job">
                          <span class={`fp-chip ${statusClass(j.status)}`}>{statusLabel(j.status)}</span>
                          <span class="mono">{j.name}</span>
                          {j.kind === "bridge" && j.downstreamPipelineId && <span class="dim">{tForge("forge.child_pipeline")}{j.downstreamPipelineId}</span>}
                          {j.status === "failed" && (
                            <>
                              <button class="fp-btn small" onClick={() => void props.onOpenTrace(j)}>{tForge("forge.trace")}</button>
                              <button class="fp-btn small" onClick={() => props.onAsJobFinding(p.id, j)}>{tForge("forge.as_finding")}</button>
                            </>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {overview.pipelineStaleError && <div class="fp-warn">{tForge("forge.pipelines_colon")} {overview.pipelineStaleError}</div>}
      </section>

      <section class="fp-section">
        <h3>{tForge("forge.threads")}</h3>
        <button class="fp-btn small" onClick={() => void props.onLoadThreads()}>{tForge("forge.load")}</button>
        {threadsTruncated && <div class="dim"> {tForge("forge.more_discussions")}</div>}
        {threads?.map((th) => (
          <div key={th.id} class="fp-thread">
            {th.notes.slice(0, 3).map((n, i) => (
              <div key={i} class={n.system ? "fp-note system" : "fp-note"}>
                <span class="mono dim">{n.author}</span>
                <blockquote>{n.body}</blockquote>
              </div>
            ))}
            <button class="fp-btn small" onClick={() => props.onAsThreadFinding(th)}>{tForge("forge.as_finding")}</button>
          </div>
        ))}
      </section>

      <section class="fp-section">
        <h3>{tForge("forge.send_finding")}</h3>
        <textarea
          class="fp-finding"
          rows={4}
          placeholder={tForge("forge.finding_data")}
          value={finding}
          maxLength={8000}
          onInput={(e) => props.onFindingChange((e.target as HTMLTextAreaElement).value)}
        />
        <div class="fp-meta dim">
          {tForge("forge.source")} {findingSource.pipelineId ? `Pipeline #${findingSource.pipelineId}` : ""}{" "}
          {findingSource.jobId ? `· Job ${findingSource.jobId}` : ""} {findingSource.threadId ? `· Thread` : ""}{" "}
          {findingSource.pipelineId || findingSource.jobId || findingSource.threadId ? "" : "(noch keine — über Pipeline/Thread wählen)"}
        </div>
        <div class="fp-row">
          <button class="fp-btn" disabled={!finding.trim()} onClick={() => void props.onPreparePreview()}>{tForge("forge.preview")}</button>
          <button class="fp-btn" disabled={!finding.trim()} onClick={props.onIntoComposer}>{tForge("forge.into_composer")}</button>
        </div>
        {previewPrompt !== null && (
          <div class="fp-preview">
            <pre class="mono">{previewPrompt}</pre>
            <div class="fp-row">
              <button class="fp-btn small" onClick={props.onCancelPreview}>{t("common.cancel_lower")}</button>
              <button class="fp-btn primary" disabled={sendBusy} onClick={() => void props.onSendFeedback()}>
                {sendBusy ? "sendet…" : "an Agenten senden"}
              </button>
            </div>
            {sendError && <div class="fp-warn">{sendError}</div>}
          </div>
        )}
        {note && <div class="dim" role="status">{note}</div>}
        {sendError && previewPrompt === null && <div class="fp-warn">{sendError}</div>}
      </section>

      <section class="fp-section">
        <h3>{tForge("forge.draft_mr")}</h3>
        {plan === null ? (
          <button class="fp-btn" onClick={() => void props.onPrepareMr()}>{tForge("forge.prepare")}</button>
        ) : (
          <div class="fp-plan">
            <div class="fp-meta mono">
              {plan.branch} → {plan.targetBranch} · {plan.pushNeeded ? `${plan.commitsAhead.length} Commit(s) werden gepusht` : "Branch ist aktuell"}
            </div>
            <ul class="fp-commits">
              {plan.commitsAhead.map((c) => (
                <li key={c.sha} class="mono dim">{c.sha.slice(0, 8)} {c.subject}</li>
              ))}
            </ul>
            <input type="text" value={mrTitle} maxLength={120} onInput={(e) => props.onMrTitle((e.target as HTMLInputElement).value)} aria-label={tForge("forge.mr_title")} />
            <textarea rows={4} value={mrDescription} maxLength={20000} onInput={(e) => props.onMrDescription((e.target as HTMLTextAreaElement).value)} aria-label={tForge("forge.mr_description")} />
            <div class="fp-row">
              <button class="fp-btn small" onClick={props.onCancelPlan}>{t("common.cancel_lower")}</button>
              <button class="fp-btn primary" disabled={mrBusy || mrTitle.trim().length < 3} onClick={() => void props.onCreateMr()}>
                {mrBusy ? "erstellt…" : plan.pushNeeded ? "pushen & Draft-MR erstellen" : "Draft-MR erstellen"}
              </button>
            </div>
          </div>
        )}
        {mrResult && <div class="fp-warn">{mrResult}</div>}
      </section>

      <section class="fp-section">
        <h3>{tForge("forge.operations")}</h3>
        <button class="fp-btn small" onClick={() => void props.onLoadOperations()}>{tForge("forge.load")}</button>
        {operations?.map((op) => (
          <div key={op.id} class="fp-op">
            <span class={`fp-chip ${op.state === "done" ? "fp-ok" : op.state === "uncertain" ? "fp-fail" : "fp-neutral"}`}>{op.state}</span>
            <span class="mono dim">{op.kind === "draft_mr" ? tForge("forge.draft_mr") : "Feedback"} · {shortSha(op.sha)}{op.jobId ? ` · Job ${op.jobId}` : ""}</span>
            {op.detail && <span class="dim">{op.detail.slice(0, 160)}</span>}
          </div>
        ))}
      </section>
    </>
  );
}

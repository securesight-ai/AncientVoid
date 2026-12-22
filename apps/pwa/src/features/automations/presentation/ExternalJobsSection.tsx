import { useExternalJobs } from "../application/use-external-jobs.ts";
import type { ExternalJobInfo } from "@ancientvoid/contracts";
import { tAutomations } from "../i18n.ts";

/** EPIC-P73 (ADR-0094): Anzeige der Auto-Jobs außerhalb des Hub-Schedulers —
 * GitHub-Actions-Workflows und die Issue-Session-Bridge. Nur Ansehen und
 * Verlinken; verplant wird nichts hier (kein AutomationDefinition-Maschinerie). */

const STATUS_LABEL: Record<ExternalJobInfo["status"], string> = {
  queued: "wartet",
  running: "läuft",
  succeeded: "erfolgt",
  failed: "fehlgeschlagen",
  timeout: "Zeitüberschreitung",
  cancelled: "abgebrochen",
  skipped: "übersprungen",
  unknown: "unklar",
};

const SOURCE_LABEL: Record<ExternalJobInfo["source"], string> = {
  "github-actions": "GitHub Actions",
  "issue-bridge": "Issue-Bridge",
};

export function ExternalJobsSection({ offline, cacheKey }: { offline: boolean; cacheKey: string }) {
  const { data, readError } = useExternalJobs(offline, cacheKey);

  const jobs = data?.jobs ?? [];
  return <section class="automation-external" data-testid="external-jobs-section">
    <div class="swarms-list-head"><h4>{tAutomations("automations.external_automations")}</h4>{data && <span class="swarm-row-meta">{tAutomations("automations.as_of")} <time dateTime={data.atUtc}>{new Date(data.atUtc).toLocaleString("de-DE")}</time></span>}</div>
    {offline && <p role="status">{tAutomations("automations.offline_saved")}</p>}
    {data?.staleError && <div class="files-error" role="alert" data-testid="external-jobs-stale">{data.staleError}</div>}
    {readError && !data && <div class="files-error" role="alert">{readError}</div>}
    {jobs.length === 0
      ? <div class="ui-empty" data-testid="external-jobs-empty">{data ? "Keine externen Automatismen konfiguriert — GitHub-Token (issues-Sektion) bzw. Issue-Bridge fehlt." : "lade…"}</div>
      : <ul class="automation-external-list">{jobs.map((job, i) => <li key={`${job.source}:${job.name}:${i}`}>
        <span class="swarm-pill" data-testid="external-job-status">{STATUS_LABEL[job.status]}</span>
        <span class="swarm-row-title">{job.name}</span>
        <span class="swarm-row-meta">{SOURCE_LABEL[job.source]}{job.detail ? ` · ${job.detail}` : ""}</span>
        {job.url && <a class="swarm-row-meta" href={job.url} target="_blank" rel="noreferrer">{tAutomations("automations.open")}</a>}
      </li>)}</ul>}
  </section>;
}

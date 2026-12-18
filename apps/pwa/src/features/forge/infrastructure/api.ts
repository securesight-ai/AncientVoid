import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type {
  DraftMrPlan,
  DraftMrResult,
  ForgeApiPort,
  ForgeClient,
  ForgeCreatedSession,
  ForgeIssueSummary,
  ForgeJobSummary,
  ForgeLink,
  ForgeOperation,
  ForgeOverview,
  ForgeThread,
  ForgeTraceView,
} from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null | undefined, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

function clientFor(api: Http["api"], hostId?: string | null): ForgeClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    forgeOverview: (id) => api<ForgeOverview>(P(`/api/sessions/${id}/forge/overview`)),
    forgeLink: (id, url) =>
      api<{ link: ForgeLink }>(P(`/api/sessions/${id}/forge/link`), {
        method: "POST",
        body: JSON.stringify({ url }),
      }),
    forgeUnlink: (id) =>
      api<{ ok: boolean }>(P(`/api/sessions/${id}/forge/link`), { method: "DELETE", body: "{}" }),
    forgeJobs: (id, pipelineId) =>
      api<{ items: ForgeJobSummary[]; cachedAt: string; staleError: string | null }>(
        P(`/api/sessions/${id}/forge/jobs?pipelineId=${pipelineId}`),
      ),
    forgeThreads: (id) =>
      api<{ items: ForgeThread[]; truncated: boolean; cachedAt: string; staleError: string | null }>(
        P(`/api/sessions/${id}/forge/threads`),
      ),
    forgeTrace: (id, jobId, pipelineId) =>
      api<ForgeTraceView>(
        P(
          `/api/sessions/${id}/forge/trace?jobId=${jobId}${pipelineId !== null ? `&pipelineId=${pipelineId}` : ""}`,
        ),
      ),
    forgeIssues: (id) =>
      api<{
        host: string;
        projectId: number;
        items: ForgeIssueSummary[];
        truncated: boolean;
        cachedAt: string;
        staleError: string | null;
      }>(P(`/api/sessions/${id}/forge/issues`)),
    forgeFeedbackPreview: (id, body) =>
      api<{ prompt: string }>(P(`/api/sessions/${id}/forge/feedback/preview`), {
        method: "POST",
        body: JSON.stringify(body),
      }),
    forgeFeedbackSend: (id, body) =>
      api<{ ok: boolean; prompt?: string; detail?: string }>(P(`/api/sessions/${id}/forge/feedback`), {
        method: "POST",
        body: JSON.stringify(body),
      }),
    forgeMrPlan: (id) =>
      api<DraftMrPlan>(P(`/api/sessions/${id}/forge/mr/plan`), { method: "POST", body: "{}" }),
    forgeMrCreate: (id, body) =>
      api<DraftMrResult>(P(`/api/sessions/${id}/forge/mr/create`), {
        method: "POST",
        body: JSON.stringify(body),
      }),
    forgeOperations: (id) =>
      api<{ items: ForgeOperation[]; journalSkippedLines: number }>(P(`/api/sessions/${id}/forge/operations`)),
    createSession: (body) =>
      api<ForgeCreatedSession>(P("/api/sessions"), {
        method: "POST",
        body: JSON.stringify(body),
      }),
  };
}

/** Feature-eigene Forge-HTTP (aus shared/api.ts herausgelöst, T112.82). */
export function createForgeHttpClient({ api }: Http): ForgeApiPort {
  return { forHost: (hostId) => clientFor(api, hostId) };
}

import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type {
  ActionDefinition,
  ActionRun,
  CodeApiPort,
  CodeClient,
  CodeFile,
  CodeSearchResult,
} from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null | undefined, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

function clientFor(api: Http["api"], hostId?: string | null): CodeClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    codeSearch: (sessionId, q, mode) =>
      api<CodeSearchResult>(
        P(`/api/code/search?session=${encodeURIComponent(sessionId)}&q=${encodeURIComponent(q)}&mode=${mode}`),
      ),
    codeFile: (sessionId, path) =>
      api<CodeFile>(P(`/api/code/file?session=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(path)}`)),
    sessionActions: (sessionId) =>
      api<{ actions: ActionDefinition[]; runs: ActionRun[] }>(P(`/api/sessions/${sessionId}/actions`)),
    runAction: (sessionId, actionId, params) =>
      api<ActionRun>(P(`/api/sessions/${sessionId}/actions/${encodeURIComponent(actionId)}`), {
        method: "POST",
        body: JSON.stringify({ params }),
      }),
    stopAction: (sessionId, runId) =>
      api<ActionRun>(P(`/api/sessions/${sessionId}/actions/runs/${runId}/stop`), {
        method: "POST",
        body: "{}",
      }),
  };
}

/** Feature-eigene Code-HTTP (aus shared/api.ts herausgelöst, T112.79). */
export function createCodeHttpClient({ api }: Http): CodeApiPort {
  return { forHost: (hostId) => clientFor(api, hostId) };
}

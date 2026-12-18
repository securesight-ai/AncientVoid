import type { EntireCheckpoint, EntireResult, EntireTimeline, EntireTrails, GitGraphReport } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { GitGraphApiPort } from "../application/ports.ts";

const ENTIRE_TIMEOUT_MS = 45_000;
const entireInit = (): RequestInit => ({ signal: AbortSignal.timeout(ENTIRE_TIMEOUT_MS) });

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** ADR-0071 und ADR-0132: Git-Graph und Entire, nur lesend (T112.94 aus shared/api.ts). */
function gitGraphApi(api: Http["api"], hostId: string | null): GitGraphApiPort {
  const P = (path: string) => hostPath(hostId, path);
  return {
    gitGraph: (target) => api<GitGraphReport>(P(`/api/git-graph?${target}`)),
    entireTrails: (target) => api<EntireResult<EntireTrails>>(P(`/api/entire/trails?${target}`), entireInit()),
    entireTimeline: (target, trail, branch) =>
      api<EntireResult<EntireTimeline>>(P(`/api/entire/timeline?${target}&trail=${trail}&branch=${encodeURIComponent(branch)}`), entireInit()),
    entireCheckpoint: (target, id) => api<EntireResult<EntireCheckpoint>>(P(`/api/entire/checkpoints/${encodeURIComponent(id)}?${target}`), entireInit()),
  };
}

export const createGitGraphApiFor = ({ api }: Http) => (hostId: string | null): GitGraphApiPort => gitGraphApi(api, hostId);

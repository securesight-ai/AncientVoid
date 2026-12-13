import type { VcsSurfacesReport } from "@ancientvoid/contracts";
import { api } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { VcsClient } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null | undefined, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** Feature-eigene VCS-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.65). */
export function createVcsHttpClient(): VcsClient {
  return {
    surfaces: (sessionId, hostId) =>
      api<VcsSurfacesReport>(
        hostPath(hostId, `/api/vcs-surfaces?session=${encodeURIComponent(sessionId)}`),
      ),
  };
}

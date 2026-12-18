import type { GraphDiagnosis, GraphReport } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { GraphApi } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** ADR-0062 (T112.98 aus shared/api.ts). */
function graphApi(api: Http["api"], hostId: string | null): GraphApi {
  const P = (path: string) => hostPath(hostId, path);
  return {
    graph: (target) => api<GraphReport>(P(`/api/graph?${target}`)),
    graphDiagnose: (target) => api<GraphDiagnosis>(P(`/api/graph/diagnose?${target}`), { method: "POST", body: "{}" }),
  };
}

export const createGraphApiFor = ({ api }: Http) => (hostId: string | null): GraphApi => graphApi(api, hostId);

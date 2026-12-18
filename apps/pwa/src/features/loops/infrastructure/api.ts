import type { LoopInfo, LoopTarget } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { LoopsClient } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** EPIC-P19 (T112.97 aus shared/api.ts). */
function loopsClient(api: Http["api"], hostId: string | null): LoopsClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    loops: () => api<LoopInfo[]>(P("/api/loops")),
    loopTargets: (id, project) => api<LoopTarget[]>(P(`/api/loops/${encodeURIComponent(id)}/targets?project=${encodeURIComponent(project)}`)),
    factoryCommand: async (id, body) => {
      try {
        return await api<{ ok: boolean; detail?: string }>(P(`/api/factory/${id}/command`), { method: "POST", body: JSON.stringify(body) });
      } catch (err) {
        return { ok: false, detail: err instanceof Error ? err.message : "Befehl fehlgeschlagen" };
      }
    },
  };
}

export const createLoopsClientFor = ({ api }: Http) => (hostId: string | null): LoopsClient => loopsClient(api, hostId);

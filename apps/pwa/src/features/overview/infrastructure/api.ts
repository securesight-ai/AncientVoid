import type { UnifiedSearchResponse } from "@ancientvoid/contracts";
import { tOverview } from "../i18n.ts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { OverviewClient, OverviewProject, OverviewSession } from "../application/ports.ts";

function hostPath(hostId: string | null | undefined, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

/** Feature-eigene Overview-HTTP-Methoden (aus shared/api.ts, T112.66). */
export function createOverviewHttpClient({ api }: Http): OverviewClient {
  const hub = {
    projects: () =>
      api<{ projects: OverviewProject[]; warnings: string[] }>("/api/projects"),
    searchAll: (input: { q: string; scope: "sessions"; limit: number }) => {
      const p = new URLSearchParams();
      p.set("q", input.q);
      p.set("scope", input.scope);
      p.set("limit", String(input.limit));
      return api<UnifiedSearchResponse>(`/api/search/all?${p}`).then((r) => ({
        sessions: r.sessions,
        sessionTotal: r.sessionTotal,
      }));
    },
    createSession: (body: { adapter: string; project: string }) =>
      api<OverviewSession>("/api/sessions", { method: "POST", body: JSON.stringify(body) }),
  };

  return {
    ...hub,
    forHost: (hostId) => ({
      setArchived: (id, archived) =>
        api<OverviewSession>(hostPath(hostId, `/api/sessions/${id}/archive`), {
          method: "POST",
          body: JSON.stringify({ archived }),
        }),
      setSessionMeta: (id, meta) =>
        api<OverviewSession>(hostPath(hostId, `/api/sessions/${id}/meta`), {
          method: "POST",
          body: JSON.stringify(meta),
        }),
      setDone: (id, done) =>
        api<OverviewSession>(hostPath(hostId, `/api/sessions/${id}/done`), {
          method: "POST",
          body: JSON.stringify({ done }),
        }),
      deleteSession: async (id, stopFirst) => {
        const path = hostPath(hostId, `/api/sessions/${id}`);
        if (stopFirst) {
          const ack = await api<{ ok: boolean; detail?: string; approvalId?: string }>(`${path}/stop`, { method: "POST", body: "{}" });
          if (!ack.ok || ack.approvalId) throw new Error(ack.detail || tOverview("overview.stop_required"));
        }
        await api<void>(path, { method: "DELETE", body: "{}" });
      },
    }),
  };
}

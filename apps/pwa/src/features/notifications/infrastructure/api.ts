import { paketCheckPath, type PaketCheck } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { NotificationsApiPort, NotificationsClient } from "../application/ports.ts";
import type { HubNotification } from "../domain/types.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

function clientFor({ api, apiResponse }: Pick<Http, "api" | "apiResponse">, hostId: string | null): NotificationsClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    notifications: async (after) => {
      const res = await apiResponse(P(`/api/notifications?after=${after}&limit=200`));
      return { ...((await res.json()) as { items: HubNotification[]; lastId: number }), cachedAt: res.headers.get("X-AncientVoid-Cached-At") };
    },
    pakete: update => api<PaketCheck | null>(P(paketCheckPath), update ? { method: "PUT", body: JSON.stringify(update) } : {}),
    pendingApprovals: () => api<{ sessionId: string }[]>(P("/api/approvals?status=pending")),
    /** EPIC-P67 T67.6: ruft genau den mitgelieferten Hub-Pfad. */
    runNotificationAction: (path) => api<unknown>(P(path), { method: "POST", body: "{}" }),
  };
}

export function createNotificationsHttpClient({ api, apiResponse }: Http): NotificationsApiPort {
  return {
    forHost: (hostId) => clientFor({ api, apiResponse }, hostId),
  };
}

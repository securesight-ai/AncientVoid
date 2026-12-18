import type { Http } from "../../../shared/session/http.ts";
import type { FleetClient, FleetPeer } from "../application/ports.ts";

/** Feature-eigene Fleet-HTTP-Methoden (T112.73). */
export function createFleetHttpClient({ api }: Http): FleetClient {
  return {
    fleetHello: () => api<{ hostId: string; protocolVersion: number }>("/api/fleet/hello"),
    fleetPeers: () => api<FleetPeer[]>("/api/fleet/peers"),
    fleetInvite: () =>
      api<{ code: string; expiresAt: string }>("/api/fleet/invites", {
        method: "POST",
        body: "{}",
      }),
    fleetAddPeer: (url, code) =>
      api<FleetPeer>("/api/fleet/peers", {
        method: "POST",
        body: JSON.stringify({ url, code }),
      }),
    fleetRemovePeer: (hostId) =>
      api<{ ok: boolean }>(`/api/fleet/peers/${encodeURIComponent(hostId)}`, {
        method: "DELETE",
        body: "{}",
      }),
  };
}

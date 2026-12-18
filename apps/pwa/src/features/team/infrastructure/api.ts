import type { Http } from "../../../shared/session/http.ts";
import type { TeamClient, TeamPairingStatus, TeamPeerPin } from "../application/ports.ts";

/** Feature-eigene Team-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.63). */
export function createTeamHttpClient({ api }: Http): TeamClient {
  return {
    pairingStatus: () => api<TeamPairingStatus>("/api/teams/pairing"),
    pins: async () => (await api<{ pins: TeamPeerPin[] }>("/api/teams/pins")).pins,
    invite: (label) =>
      api<{ teamId: string; inviteText: string }>("/api/teams", {
        method: "POST",
        body: JSON.stringify({ label }),
      }),
    join: (inviteText, label) =>
      api<TeamPairingStatus>("/api/teams/join", {
        method: "POST",
        body: JSON.stringify({ inviteText, label }),
      }),
    confirmCodeB: (code) =>
      api<TeamPairingStatus>("/api/teams/pairings/current/confirm", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    confirmCodeA: (code) =>
      api<TeamPairingStatus>("/api/teams/join/confirm", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
  };
}

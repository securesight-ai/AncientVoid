import type { Http } from "../../../shared/session/http.ts";
import type { NyxApproval, NyxClient, NyxSession } from "../application/ports.ts";

/**
 * Gleicher KEY wie shared/first-run — eine entschiedene Freigabe zählt fürs Erststart-Signal
 * (EPIC-P57 T57.9), auch wenn der Aufruf nicht über shared/api läuft.
 */
const FIRST_RUN_KEY = "ancientvoid.firstRun";

function noteApprovalDecided(): void {
  try {
    if (localStorage.getItem(FIRST_RUN_KEY) !== "armed") return;
    localStorage.setItem(FIRST_RUN_KEY, "signal");
  } catch {
    /* Speicher voll: kein Signal */
  }
}

/** Feature-eigene Nyx-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.77). */
export function createNyxHttpClient({ api }: Http): NyxClient {
  return {
    fleet: () => api<{ sessions: NyxSession[] }>("/api/fleet"),
    sessions: () => api<NyxSession[]>("/api/sessions"),
    approvals: (status) =>
      api<NyxApproval[]>(`/api/approvals${status ? `?status=${status}` : ""}`),
    decideApproval: (id, decision, reason, answers) =>
      api<NyxApproval>(`/api/approvals/${id}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          ...(reason ? { reason } : {}),
          ...(answers ? { answers } : {}),
        }),
      }).then((r) => {
        noteApprovalDecided();
        return r;
      }),
  };
}

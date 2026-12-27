import type { Http } from "../../../shared/session/http.ts";
import type { ApprovalRequest, ApprovalsClient } from "../application/ports.ts";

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

/** Feature-eigene Approvals-HTTP (aus shared/api.ts herausgelöst, T112.83). `onDecided` läuft nach jeder angenommenen Entscheidung. */
export function createApprovalsHttpClient({ api }: Http, onDecided: () => void): ApprovalsClient {
  const afterDecide = (r: ApprovalRequest): ApprovalRequest => {
    noteApprovalDecided();
    onDecided();
    return r;
  };
  return {
    approvals: (status) =>
      api<ApprovalRequest[]>(`/api/approvals${status ? `?status=${status}` : ""}`),
    decideApproval: (id, decision, reason, answers, options) =>
      api<ApprovalRequest>(`/api/approvals/${id}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          ...(reason ? { reason } : {}),
          ...(answers ? { answers } : {}),
          ...(options?.withoutPasskey ? { withoutPasskey: true } : {}),
        }),
      }).then(afterDecide),
    webauthnAssertOptions: (approvalId) =>
      api<unknown>(`/api/approvals/${approvalId}/webauthn/assert-options`, {
        method: "POST",
        body: "{}",
      }),
    decideApprovalBiometric: (approvalId, decision, response, reason) =>
      api<ApprovalRequest>(`/api/approvals/${approvalId}/webauthn/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          response,
          ...(reason ? { reason } : {}),
        }),
      }).then(afterDecide),
    webauthnStatus: () => api<{ registered: boolean }>("/api/webauthn/status"),
    webauthnRegisterOptions: () => api<unknown>("/api/webauthn/register/options", { method: "POST", body: "{}" }),
    webauthnRegisterVerify: (response) =>
      api<{ ok: boolean }>(`/api/webauthn/register/verify`, { method: "POST", body: JSON.stringify(response) }),
  };
}

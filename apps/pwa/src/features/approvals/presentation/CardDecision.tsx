import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { useApprovalsFrame } from "../application/frame-context.ts";
import type { ApprovalsClient, CardDecisionRequest } from "../application/ports.ts";
import { toolInputText } from "../domain/tool-input.ts";
import { AssessmentBadge } from "./AssessmentBadge.tsx";
import { tApprovals } from "../i18n.ts";

function secondsLeft(timeoutAt: string): number {
  return Math.max(0, Math.round((new Date(timeoutAt).getTime() - Date.now()) / 1000));
}

/**
 * EPIC-P43 T43.3: Entscheidung auf der Übersichtskarte — Befehl, Laya, Restzeit,
 * Erlauben/Ablehnen. Gleicher Hub-Weg wie `ApprovalCard`.
 */
export function CardDecision({
  req,
  onDecided,
  api,
}: {
  req: CardDecisionRequest;
  onDecided: () => void;
  api?: ApprovalsClient;
}) {
  const approvalsFrame = useApprovalsFrame();
  const client = api ?? approvalsFrame.api;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const decide = async (decision: "approve" | "reject") => {
    setBusy(true);
    setError("");
    try {
      await client.decideApproval(req.id, decision);
      onDecided();
    } catch (err) {
      setError(err instanceof Error ? err.message : tApprovals("approvals.decision_failed"));
      setBusy(false);
    }
  };
  return (
    <div class="card-decision" data-approval={req.id}>
      <div class="card-decision-what">
        {req.tool ? (
          <>
            <span class="badge tool-badge">{req.tool.name}</span>
            <code class="card-decision-input mono">{toolInputText(req.tool.input)}</code>
          </>
        ) : (
          <span class="card-decision-input">{req.summary}</span>
        )}
      </div>
      {req.assessment && <AssessmentBadge a={req.assessment} />}
      {error && <div class="reply-error">{error}</div>}
      <div class="card-decision-actions">
        <Button
          aria-busy={busy}
          disabled={busy}
          onClick={() => void decide("approve")}
          variant="primary"
          class={busy ? "busy" : undefined}
        >
          {req.tool ? tApprovals("approvals.allow") : t("approvals.approve")}
        </Button>
        <Button disabled={busy} onClick={() => void decide("reject")} variant="danger">
          {t("approvals.decline")}
        </Button>
        <span class="card-decision-left num dim">
          {tApprovals("approvals.still")} {secondsLeft(req.timeoutAt)} s
        </span>
      </div>
    </div>
  );
}

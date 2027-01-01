import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { Button, Card, ConfirmDialog } from "../../../shared/ui/index.ts";
import { useApprovalDecision } from "../application/use-approval-decision.ts";
import { hubSays, usePasskey } from "../application/use-passkey.ts";
import type { ApprovalRequest, ApprovalsClient } from "../application/ports.ts";
import { toolInputText } from "../domain/tool-input.ts";
import { AssessmentBadge } from "./AssessmentBadge.tsx";
import { QuestionForm } from "./QuestionForm.tsx";
import { SpeakButton } from "./SpeakButton.tsx";
import { tApprovals } from "../i18n.ts";

const OPERATION_LABEL: Partial<Record<NonNullable<ApprovalRequest["operation"]>["state"], string>> = {
  dispatching: tApprovals("approvals.will_execute"),
  done: tApprovals("approvals.executed"),
  failed: tApprovals("approvals.not_executed"),
  uncertain: tApprovals("approvals.execution_uncertain"),
};

function secondsLeft(timeoutAt: string): number {
  return Math.max(0, Math.round((new Date(timeoutAt).getTime() - Date.now()) / 1000));
}

function riskBadge(cls: ApprovalRequest["class"]) {
  if (cls === "destructive") return <span class="badge risk-destructive">{tApprovals("approvals.destructive_biometric")}</span>;
  return <span class="badge risk-write">{tApprovals("approvals.confirmation")}</span>;
}

export function ApprovalCard({
  req,
  onDecided,
  api,
}: {
  req: ApprovalRequest;
  onDecided: () => void;
  api?: ApprovalsClient;
}) {
  const [reason, setReason] = useState("");
  const { busy, error, decide, decideBiometric, client } = useApprovalDecision(onDecided, api);
  const pending = req.status === "pending";
  const destructive = req.class === "destructive";
  const questions = req.tool?.questions;
  const isQuestion = req.action === "tool.question" || Boolean(questions?.length);

  // BUG-0483: Eine destruktive Karte ist immer entscheidbar — auch ohne Passkey. Die Karte kennt den Stand
  // vor dem Klick: mit Passkey freigeben, ohne ausdrücklich nachfragen; Ablehnen geht immer.
  const passkey = usePasskey(pending && destructive ? client : undefined);
  const { registering, error: passkeyError } = passkey;
  const [confirmWithoutPasskey, setConfirmWithoutPasskey] = useState(false);
  const withPasskey = passkey.state !== "none" && passkey.state !== "unavailable";
  /** Der Stand war unbekannt oder hat sich geändert: kein Passkey — dann steht der ausdrückliche Weg offen. */
  const approveWithPasskey = () =>
    decideBiometric(req.id, "approve", reason || undefined, (err) => {
      if (!hubSays(err, "passkey_missing")) return false;
      passkey.setState("none");
      setConfirmWithoutPasskey(true);
      return true;
    });
  /** Vor der Bestätigung wurde ein Passkey registriert: Die Freigabe braucht ihn, die Karte kehrt dazu zurück. */
  const passkeyArrived = (err: unknown) => {
    if (!hubSays(err, "passkey_registered")) return false;
    passkey.setState("registered");
    return false;
  };

  return (
    <Card class="approval-card">
      <div class="approval-card-head">
        {isQuestion ? <span class="badge question">{t("notifications.section_question")}</span> : riskBadge(req.class)}
        {pending && (
          <span class="approval-countdown mono">
            {tApprovals("approvals.expires_in")} {secondsLeft(req.timeoutAt)}s
          </span>
        )}
        {!pending && <span class={`badge status-${req.status}`}>{req.status}</span>}
      </div>
      {req.assessment && <AssessmentBadge a={req.assessment} />}
      {req.tool && !req.tool.questions ? (
        <>
          <div class="approval-summary">
            <span class="badge tool-badge">{req.tool.name}</span> {tApprovals("approvals.wants_to_run")}
          </div>
          <pre class="tool-input mono">{toolInputText(req.tool.input)}</pre>
        </>
      ) : (
        <div class="approval-summary">{req.summary}</div>
      )}
      {isQuestion && (
        <p class="approval-speak" data-testid="approval-speak">
          <SpeakButton text={req.summary} />
        </p>
      )}
      <div class="dim" style="font-size: calc(11px * var(--font-scale, 1))">
        {t("common.session_cap")} {req.sessionId.slice(0, 8)} · {req.action}
      </div>

      {pending && !!questions?.length && (
        <>
          {error && <div style="color: var(--err); font-size: calc(12px * var(--font-scale, 1))">{error}</div>}
          <QuestionForm
            questions={questions}
            busy={busy}
            onAnswer={(answers) => void decide(req.id, "approve", reason || undefined, answers)}
            onReject={() => void decide(req.id, "reject", reason || undefined)}
          />
        </>
      )}
      {pending && isQuestion && !questions?.length && (
        <>
          <p role="alert">{tApprovals("approvals.no_question")}</p>
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy} onClick={() => void decide(req.id, "reject", reason || undefined)} variant="danger">
            {t("approvals.decline")}
          </Button>
        </>
      )}
      {pending && !isQuestion && (
        <>
          {req.reasonRequired && (
            <textarea
              class="approval-reason"
              placeholder={tApprovals("approvals.reason_required_ph")}
              value={reason}
              onInput={(e) => setReason((e.target as HTMLTextAreaElement).value)}
            />
          )}
          {(error || passkeyError) && (
            <div style="color: var(--err); font-size: calc(12px * var(--font-scale, 1))">{error || passkeyError}</div>
          )}
          {destructive && passkey.state === "none" && (
            <div class="approval-passkey">
              <p class="approval-passkey-hint" role="status">
                {tApprovals("approvals.passkey_missing", { host: location.hostname })}
              </p>
              <Button disabled={busy || registering} onClick={() => void passkey.register()} variant="subtle" class={registering ? "busy" : undefined}>
                {registering ? t("common.loading_dots") : tApprovals("approvals.passkey_register")}
              </Button>
            </div>
          )}
          {destructive && passkey.state === "unavailable" && (
            <p class="approval-passkey-hint" role="status">
              {tApprovals("approvals.passkey_unavailable")}
            </p>
          )}
          <div class="approval-actions">
            {destructive ? (
              <>
                <Button
                  aria-busy={busy}
                  disabled={busy || (req.reasonRequired && !reason.trim())}
                  onClick={() => void (withPasskey ? approveWithPasskey() : setConfirmWithoutPasskey(true))}
                  variant="primary"
                  class={busy ? "busy" : undefined}
                >
                  {busy ? t("common.loading_dots") : withPasskey ? tApprovals("approvals.passkey_approve") : t("approvals.approve")}
                </Button>
                <Button
                  aria-busy={busy}
                  disabled={busy}
                  onClick={() => void decide(req.id, "reject", reason || undefined)}
                  variant="danger"
                  class={busy ? "busy" : undefined}
                >
                  {busy ? t("common.loading_dots") : t("approvals.decline")}
                </Button>
                <ConfirmDialog
                  open={confirmWithoutPasskey}
                  onClose={() => setConfirmWithoutPasskey(false)}
                  onConfirm={() => {
                    setConfirmWithoutPasskey(false);
                    return void decide(req.id, "approve", reason || undefined, undefined, { withoutPasskey: true }, passkeyArrived);
                  }}
                  title={tApprovals("approvals.without_passkey_title")}
                  body={
                    <>
                      {tApprovals("approvals.without_passkey_body")}
                      <pre class="tool-input mono">{req.tool ? toolInputText(req.tool.input) : req.summary}</pre>
                    </>
                  }
                  danger
                  confirmLabel={tApprovals("approvals.without_passkey_confirm")}
                  cancelLabel={t("common.cancel")}
                  busy={busy}
                  testid="approval-without-passkey"
                />
              </>
            ) : (
              <>
                <Button
                  aria-busy={busy}
                  disabled={busy || (req.reasonRequired && !reason.trim())}
                  onClick={() => void decide(req.id, "approve", reason || undefined)}
                  variant="primary"
                  class={busy ? "busy" : undefined}
                >
                  {busy ? t("common.loading_dots") : req.tool ? tApprovals("approvals.allow") : t("approvals.approve")}
                </Button>
                <Button
                  aria-busy={busy}
                  disabled={busy}
                  onClick={() => void decide(req.id, "reject", reason || undefined)}
                  variant="danger"
                  class={busy ? "busy" : undefined}
                >
                  {busy ? t("common.loading_dots") : t("approvals.decline")}
                </Button>
              </>
            )}
          </div>
        </>
      )}

      {!pending && req.reason && (
        <div class="dim" style="font-size: calc(11px * var(--font-scale, 1)); margin-top: 4px">
          {tApprovals("approvals.reason_colon")} {req.reason}
        </div>
      )}
      {!pending && req.decidedByLabel && (
        <div class="dim" style="font-size: calc(11px * var(--font-scale, 1))">
          {tApprovals("approvals.decided_by")} {req.decidedByLabel} {tApprovals("approvals.signed")} {req.signature ? "✓" : "—"}
        </div>
      )}
      {!pending && req.operation && OPERATION_LABEL[req.operation.state] && (
        <div class={`approval-outcome ${req.operation.state}`}>
          {OPERATION_LABEL[req.operation.state]}
          {req.operation.state !== "done" && req.operation.outcome ? ` — ${req.operation.outcome}` : ""}
        </div>
      )}
    </Card>
  );
}

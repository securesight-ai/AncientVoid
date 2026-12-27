import { useState } from "preact/hooks";
import { startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useApprovalsFrame } from "./frame-context.ts";
import type { ApprovalsClient, DecideOptions } from "./ports.ts";
import { tApprovals } from "../i18n.ts";

/** Entscheidung über eine Freigabe: Zustand (busy/error) und die Hub-Aufrufe. `api` überschreibt den Frame
 * (overview und nyx reichen ihren eigenen Client durch). Mit `keepBusyOnSuccess` bleibt `busy` nach einer
 * gelungenen Entscheidung gesetzt (die Übersichtskarte verschwindet danach). */
export function useApprovalDecision(onDecided: () => void, api?: ApprovalsClient, keepBusyOnSuccess = false) {
  const approvalsFrame = useApprovalsFrame();
  const client = api ?? approvalsFrame.api;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** `handled` darf einen Fehler selbst behandeln (true: die Karte zeigt ihn nicht als Text). */
  const run = async (
    work: () => Promise<unknown>,
    fallback: "approvals.decision_failed" | "approvals.biometric_failed",
    handled?: (err: unknown) => boolean,
  ) => {
    setBusy(true);
    setError("");
    try {
      await work();
      onDecided();
      if (!keepBusyOnSuccess) setBusy(false);
    } catch (err) {
      if (!handled?.(err)) setError(err instanceof Error ? err.message : tApprovals(fallback));
      setBusy(false);
    }
  };

  const decide = (
    id: string,
    decision: "approve" | "reject",
    reason?: string,
    answers?: Record<string, string>,
    options?: DecideOptions,
    handled?: (err: unknown) => boolean,
  ) => run(() => client.decideApproval(id, decision, reason, answers, options), "approvals.decision_failed", handled);

  const decideBiometric = (id: string, decision: "approve" | "reject", reason?: string, handled?: (err: unknown) => boolean) =>
    run(async () => {
      const options = (await client.webauthnAssertOptions(id)) as PublicKeyCredentialRequestOptionsJSON;
      const assertion = await startAuthentication({ optionsJSON: options });
      await client.decideApprovalBiometric(id, decision, assertion, reason);
    }, "approvals.biometric_failed", handled);

  return { busy, error, decide, decideBiometric, client };
}

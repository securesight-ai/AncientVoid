/** Die Formen einer Freigabe-Entscheidung (T2.4, ADR-0007) — ohne Datenbankanteil. */
import type { ApprovalRequest } from "@ancientvoid/contracts";

/** BUG-0483: die Route erlaubt die Freigabe ohne Passkey, weil für Gerät und Adresse keiner registriert ist. */
export interface DecideOptions {
  withoutPasskey?: boolean;
}

export interface DecideResult {
  ok: boolean;
  detail?: string;
  request?: ApprovalRequest;
}

export type ApprovalDecisionListener = (
  request: ApprovalRequest,
  decidedByLabel: string,
) => void | Promise<void>;

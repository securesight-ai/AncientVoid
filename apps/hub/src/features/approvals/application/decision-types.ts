/** Die Formen einer Freigabe-Entscheidung (T2.4, ADR-0007) — ohne Datenbankanteil. */
import type { ApprovalRequest } from "@ancientvoid/contracts";

export interface DecideResult {
  ok: boolean;
  detail?: string;
  request?: ApprovalRequest;
}

export type ApprovalDecisionListener = (
  request: ApprovalRequest,
  decidedByLabel: string,
) => void | Promise<void>;

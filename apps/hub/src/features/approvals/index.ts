/** approvals-Fläche: Freigabe-Warteschlange (ADR-0007) und Protokoll freigegebener Operationen. */
import { ApprovalService } from "./application/approval-service.ts";
import { OperationStore } from "./application/operation-store.ts";
import type { ApprovalsApi, OperationsApi } from "./application/api.ts";
import type { ApprovalsDb } from "./application/ports.ts";

export type { ApprovalsApi, OperationsApi } from "./application/api.ts";

/** Genau ein Pflicht-Parameter (D4): die Datenbank, an der Warteschlange und Protokoll hängen. */
export interface ApprovalsPorts {
  db: ApprovalsDb;
}

export interface ApprovalsBundle {
  approvals: ApprovalsApi;
  operations: OperationsApi;
}

export function createApprovalsFeature(ports: ApprovalsPorts): ApprovalsBundle {
  return {
    approvals: new ApprovalService(ports.db),
    operations: new OperationStore(ports.db),
  };
}

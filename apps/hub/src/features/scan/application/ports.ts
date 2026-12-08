import type { ApprovalRequest, OperationKind, OperationState, PendingOperation } from "@ancientvoid/contracts";

/**
 * Die Freigabe-Ports von `scan` — siehe `service.ts`. Eigene Datei, weil die Ports nur die
 * Signaturen nennen, die `scan` braucht (EPIC-P106 T106.46, Regel D1).
 */
/**
 * Freigabe-Warteschlange und Operations-Protokoll aus Sicht von `scan` (EPIC-P106 T106.46):
 * die Fläche wohnt im Hub, der Kern importiert sie nicht (Regel D1). `composition/` reicht die
 * eine Instanz nach (Weg B1); hier stehen nur die gebrauchten Signaturen.
 */
export interface ScanOperations {
  create(id: string, sessionId: string, kind: OperationKind, payload: unknown, revision: number, actor: string | null): PendingOperation;
  get(id: string): PendingOperation | undefined;
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome?: string): boolean;
}

export interface ScanApprovals {
  create(sessionId: string, cls: "write", action: string, summary: string): ApprovalRequest;
}


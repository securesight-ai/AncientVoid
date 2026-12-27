/**
 * Öffentliche API der approvals-Fläche (EPIC-P106 T106.46, Regel D2): Verbraucher außerhalb von
 * `composition/` und `main.ts` arbeiten mit diesen Typen — nie mit `infrastructure/`.
 * Die Klassen (Datenbank-Sätze, HMAC) stehen in `infrastructure/` und erklären hiermit,
 * was sie liefern; ein zweites Exemplar der Flächen-Instanzen baut niemand (B1).
 */
import type { ApprovalClass, ApprovalRequest, ApprovalStatus, OperationKind, OperationState, PendingOperation, ToolAssessment } from "@ancientvoid/contracts";
import type { ApprovalDecisionListener, DecideOptions, DecideResult } from "./decision-types.ts";

/** Wartende Freigabe beantworten — mit Geräte-Token (HMAC) oder Biometrie-Abdruck. */
export interface ApprovalsApi {
  onDecision(listener: ApprovalDecisionListener): () => void;
  drainDecisionEffects(): Promise<void>;
  create(
    sessionId: string,
    cls: Exclude<ApprovalClass, "read">,
    action: string,
    summary: string,
    reasonRequired?: boolean,
    timeoutMs?: number,
    assessment?: ToolAssessment | null,
  ): ApprovalRequest;
  get(id: string): ApprovalRequest | undefined;
  list(status?: ApprovalStatus): ApprovalRequest[];
  sweepExpired(): number;
  decide(id: string, decision: "approve" | "reject", rawDeviceToken: string, deviceLabel: string, reason?: string, options?: DecideOptions): DecideResult;
  decideBiometric(id: string, decision: "approve" | "reject", verifiedAssertionFingerprint: string, deviceLabel: string, reason?: string): DecideResult;
}

/** Freigegebene Operationen: Zustand, Antwort, Integrität (ADR-0019, T74.6). */
export interface OperationsApi {
  create(id: string, sessionId: string, kind: OperationKind, payload: unknown, revision: number, actor: string | null): PendingOperation;
  get(id: string): PendingOperation | undefined;
  /** Die Original-Instanz (nicht die Kopie) — für die `unredacted`-Prüfung. */
  exact(id: string): PendingOperation | undefined;
  list(states: readonly OperationState[], sessionId?: string): PendingOperation[];
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome?: string): boolean;
  setResponse(id: string, response: unknown): void;
  response(id: string): unknown;
  findToolRequest(sessionId: string, toolUseId: string): PendingOperation | undefined;
  intact(op: PendingOperation): boolean;
}

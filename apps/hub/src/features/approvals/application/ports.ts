/**
 * EPIC-P106 T106.46: die Häfen der approvals-Fläche. Die Fläche sieht keine Kern-Klasse
 * (Regel 3): die SQLite-Verbindung kommt als Griff der Composition (Weg B1, ADR-0146).
 */
import type { ApprovalClass, ApprovalStatus, OperationKind, OperationState } from "@ancientvoid/contracts";

interface ApprovalsStatement {
  run(...params: unknown[]): { changes: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface ApprovalsDb {
  prepare(sql: string): ApprovalsStatement;
}

/** EPIC-P112 T112.18: Datei-I/O für MCP-Bridge-Configs (presentation ohne fs). */
export interface SecureFiles {
  exists(path: string): Promise<boolean>;
  mkdir(path: string, mode: number): Promise<void>;
  writeFile(path: string, content: string, mode: number): Promise<void>;
  chmod(path: string, mode: number): Promise<void>;
}

/** Eine Freigabe, wie sie gespeichert ist (Bewertung als rohes JSON). */
export interface ApprovalRecord {
  id: string;
  sessionId: string;
  class: ApprovalClass;
  action: string;
  summary: string;
  createdAt: string;
  timeoutAt: string;
  status: ApprovalStatus;
  reasonRequired: boolean;
  reason: string | null;
  decidedAt: string | null;
  decidedByLabel: string | null;
  signature: string | null;
  payloadHash: string | null;
  assessment: string | null;
}

export interface ApprovalDecisionWrite {
  status: ApprovalStatus;
  reason: string | null;
  decidedAt: string;
  decidedByLabel: string;
  signature: string;
}

/** Fachlicher Speicher der Freigaben; SQLite liegt dahinter (T112.125). */
export interface ApprovalRepository {
  insert(record: ApprovalRecord): void;
  find(id: string): ApprovalRecord | undefined;
  list(status?: ApprovalStatus): ApprovalRecord[];
  pending(): ApprovalRecord[];
  markTimedOut(id: string, at: string): void;
  decide(id: string, decision: ApprovalDecisionWrite): void;
}

/** Eine Operation, wie sie gespeichert ist (Payload als JSON-Text). */
export interface OperationRecord {
  id: string;
  sessionId: string;
  kind: OperationKind;
  payload: string;
  payloadHash: string;
  revision: number;
  actor: string | null;
  state: OperationState;
  outcome: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Fachlicher Speicher der Operationen; jede Zustandsänderung ist ein bedingtes UPDATE. */
export interface OperationRepository {
  /** Legt die Operation an und trägt den Hash an der gleichnamigen Freigabe nach. */
  insert(record: OperationRecord): void;
  find(id: string): OperationRecord | undefined;
  list(states: readonly OperationState[], sessionId?: string): OperationRecord[];
  /** Nur wenn `id` in einem der `from`-Zustände ist; false: jemand war schneller. */
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome: string | null, at: string): boolean;
  payload(id: string): string | undefined;
  replacePayload(id: string, payload: string): void;
  saveResponse(id: string, response: string): void;
  response(id: string): string | null;
  findToolRequest(sessionId: string, toolUseId: string): OperationRecord | undefined;
  /** Der Hash, der bei der Freigabe stand; undefined: keine Freigabe zu dieser Id. */
  approvedHash(id: string): string | null | undefined;
}

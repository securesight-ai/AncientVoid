/**
 * Häfen der Wissensquellen-Fläche (EPIC-P106 T106.19).
 *
 * Die Fläche kennt weder `@ancientvoid/core` noch die approvals-Fläche (Regel 3 und D1): sie
 * beschreibt, welche Verfahren sie von der Freigabe-Warteschlange, dem Operations-Protokoll und
 * der Einstellungsablage braucht, und `composition/` reicht genau eine Instanz davon nach (Weg B1
 * — Identität zählt, weil die Freigabe und ihre Ausführung dieselbe Warteschlange sehen müssen).
 * EPIC-P112 T112.43c: node:crypto hinter KnowledgeIo (infrastructure).
 */
import type { ApprovalRequest, OperationKind, OperationState, PendingOperation } from "@ancientvoid/contracts";

export interface KnowledgeApprovals {
  create(sessionId: string, cls: "write", action: string, summary: string): ApprovalRequest;
}

export interface KnowledgeOperations {
  create(
    id: string,
    sessionId: string,
    kind: OperationKind,
    payload: unknown,
    revision: number,
    actor: string | null,
  ): PendingOperation;
  get(id: string): PendingOperation | undefined;
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome?: string): boolean;
}

/** Die Einstellungsablage (`config`-Tabelle): Persistenz der Quellen, K7-konform. */
export interface KnowledgeSettings {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

/**
 * Hafen für Zufall — application kennt nur diesen Griff;
 * infrastructure bindet node:crypto.
 */
export interface KnowledgeIo {
  randomUUID(): string;
}

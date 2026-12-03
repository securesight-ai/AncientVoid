/**
 * EPIC-P101 T101.19 — Ports des Sessions-Features (ADR-0146 § DI).
 * Gehören dem Verbraucher; Composition bindet Implementierungen.
 */
import type {
  ApprovalRequest,
  HubNotification,
  SessionRecord,
  WorkerRunner,
} from "@ancientvoid/contracts";
import type { EventStore } from "../../../platform/index.ts";
import type { AdapterRegistry } from "../../harness/index.ts";
import type { ApprovalService } from "../../approvals/index.ts";
import type { WorktreeManager } from "../../workspace/index.ts";
import type { Clock } from "../domain/clock.ts";

export type { Clock };

/** JSONL-/Blob-Ereignisspeicher — erfüllt von EventStore. */
export type EventLog = EventStore;

/** Persistenz der Session-Zeilen (Tabelle `sessions`). */
export interface SessionRepository {
  list(): SessionRecord[];
  get(sessionId: string): SessionRecord | undefined;
  persist(record: SessionRecord): void;
}

/** Worker-Laufzeit (tmux/process). */
export type WorkerPort = WorkerRunner;

/** Registrierte Adapter. */
export type AdapterPort = AdapterRegistry;

/**
 * Freigabe-Warteschlange aus Sicht von sessions.
 * Rückweg: Composition abonniert `onDecision` (kein Callback nachträglich).
 */
export type ApprovalGate = ApprovalService;

export type ApprovalDecisionListener = (
  request: ApprovalRequest,
  decidedByLabel: string,
) => void | Promise<void>;

/** Worktree-/Checkout-Isolation — erfüllt von WorktreeManager. */
export type Workplace = WorktreeManager;

/** Gespeicherte Hub-Benachrichtigungen an Nebenkanäle (z. B. Web Push). */
export interface Notifier {
  notify(n: HubNotification): unknown;
}

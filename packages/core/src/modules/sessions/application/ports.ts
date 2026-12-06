/**
 * EPIC-P101 T101.19 — Ports des Sessions-Features (ADR-0146 § DI).
 * Gehören dem Verbraucher; Composition bindet Implementierungen.
 */
import type {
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

/** Worktree-/Checkout-Isolation — erfüllt von WorktreeManager. */
export type Workplace = WorktreeManager;

/** Gespeicherte Hub-Benachrichtigungen an Nebenkanäle (z. B. Web Push). */
export interface Notifier {
  notify(n: HubNotification): unknown;
}

/** Ein Antrag an die Modell-Pforte (nur die Felder, die sessions füllt). */
export interface PforteAntrag {
  readonly endpoint: string;
  readonly inhaber: string;
  readonly priorität: "interaktiv" | "hintergrund";
  readonly warum: string;
  readonly promptToken: number | null;
  readonly maxToken: number | null;
}

/**
 * EPIC-P106 T106.4 — die Modell-Pforte aus Sicht von sessions (Implementierung: inference,
 * gebunden in der Composition). Nur die Methoden, die sessions nutzt.
 */
export interface InferenzPforte {
  durchlassen<T>(antrag: PforteAntrag, fn: () => Promise<T>): Promise<T>;
  frei(endpoint: string, inhaber: string): boolean;
  reservieren(antrag: PforteAntrag): boolean;
  freigeben(endpoint: string, inhaber: string): void;
  schluessel(endpoint: string): string | null;
  /** Weckruf, wenn ein Platz frei wird (setzt der SessionManager auf sich selbst). */
  setzeWeckruf(fn: ((endpoint: string, inhaber: string) => void) | null): void;
}

/** EPIC-P106 T106.4 — Modell für Sitzungstitel (EPIC-P15 T15.5); erfüllt von der Planner-Konfiguration. */
export interface TitleModelConfig {
  url: string;
  model: string;
  apiKey?: string | undefined;
  fetch?: typeof fetch;
  timeoutMs?: number;
  pforte?: InferenzPforte | undefined;
}

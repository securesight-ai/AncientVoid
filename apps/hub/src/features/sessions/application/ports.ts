/**
 * EPIC-P101 T101.22 / P106 T106.61–63 — Häfen der Sessions-Fläche.
 * Kein `@ancientvoid/core`: strukturelle Häfen statt Platform-Klassen
 * (EventStore-Klasse bleibt bis T106.65 in core/platform).
 */
import type {
  Adapter,
  BlobRef,
  NormalizedEvent,
  SessionRecord,
  WorkerRunner,
} from "@ancientvoid/contracts";

/** EPIC-P106 T106.37: wer sieht, ob eine Sitzung am PC offen ist (Bindung: discovery `claude agents`). */
export interface PcLiveLookup {
  find(nativeSessionId: string): Promise<{ kind: "interactive" | "background"; name: string | null; state: string | null } | null>;
}

/** Datenbankgriff — HubDatabase erfüllt das strukturell (`bigint` bei changes). */
export interface SessionsDb {
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number | bigint };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
}

/** Persistenz der Session-Zeilen (Tabelle `sessions`). */
export interface SessionRepository {
  list(): SessionRecord[];
  get(sessionId: string): SessionRecord | undefined;
  persist(record: SessionRecord): void;
}

/**
 * JSONL-/Blob-Ereignisspeicher aus Sicht von sessions.
 * Erfüllt von EventStore (core/platform); Migrationen bleiben bis T106.65 dort.
 */
export interface EventLog {
  directory(): string;
  initSession(sessionId: string): Promise<void>;
  writeBlob(sessionId: string, data: string | Uint8Array): Promise<BlobRef>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
  append(sessionId: string, events: NormalizedEvent[]): Promise<NormalizedEvent[]>;
  flush(sessionId?: string): Promise<void>;
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
  saveSnapshot(sessionId: string, snapshot: unknown): Promise<void>;
  destroySession(sessionId: string): Promise<void>;
}

/** Worker-Laufzeit (tmux/process) — Composition reicht WorkerRunner. */
export type WorkerPort = WorkerRunner;

/** Ein registrierter Adapter, wie sessions ihn liest (erfüllt von AdapterRegistry). */
interface AdapterEintrag {
  id: string;
  module: string;
  adapter: Adapter;
  capabilities: ReturnType<Adapter["capabilities"]>;
  config?: Readonly<Record<string, unknown>>;
}

/** Registrierte Adapter — Composition bindet AdapterRegistry. */
export interface AdapterPort {
  get(id: string): AdapterEintrag | undefined;
  require(id: string): AdapterEintrag;
}

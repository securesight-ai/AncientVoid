/**
 * Nahte des statistics-Features (EPIC-P106 T106.27). Die Composition liefert sie.
 */

import type { NormalizedEvent, SessionEndReason, SessionRecord, Swarm } from "@ancientvoid/contracts";

interface StatsStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff - die Composition hinterlegt `HubDatabase` dahinter. */
export interface StatsDb {
  prepare(sql: string): StatsStatement;
  exec(sql: string): unknown;
}

/** Die Sessions, deren Journal der Rollup liest. */
export interface StatsSessions {
  list(): SessionRecord[];
  tail(sessionId: string, afterSeq: number, limit: number): Promise<NormalizedEvent[]>;
}

/** Die Swarm-Liste hinter den Task-Statistiken. */
export interface StatsSwarmStore {
  list(): Swarm[];
}

// ADR-0002: eigene Hafen-Form der Flaeche, kein fremdes Feature-Import.
export interface HubSwarm {
  store: StatsSwarmStore;
  ready: Promise<void>;
}

/** Uhr des Berichts-Caches (EPIC-P112 T112.138). */
export interface StatsClock {
  nowMs(): number;
}

import type { GateWaitInterval } from "./gate-wait.ts";

/** Schnitt der Leseseite: ISO-Zeitstempel grenzen über `createdAt` ein. */
export interface FactFilter {
  project?: string;
  hostId?: string;
  harness?: string;
  since?: string;
  until?: string;
}

export interface SessionFactRow {
  sessionId: string;
  adapter: string;
  model: string | null;
  wallMs: number | null;
  activeMs: number;
  turns: number;
  openTurn: boolean;
  endReason: SessionEndReason | null;
}

export interface SessionFactWrite extends SessionFactRow {
  basisLastSeq: number;
  updatedAt: string;
  project: string;
  hostId: string;
  harness: string;
  createdAt: string;
}

export type GateFactRow = GateWaitInterval;

export interface ToolFactRow {
  tool: string;
  calls: number;
  failed: number;
  ok: number;
  errorStatusUnknown: number;
  unanswered: number;
}

export interface RecoveryFactWrite {
  interruptedAt: string;
  recoveredAt: string | null;
  recoveryMs: number | null;
}

export interface TurnFactRow {
  sessionId: string;
  turn: number;
  adapter: string;
  model: string | null;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  tokens: number | null;
  tokensSource: "native" | "estimated" | null;
  costUsd: number | null;
  events: number;
  toolCalls: number;
  outcome: "ok" | "error";
}

export interface AnomalyFactRow {
  sessionId: string;
  adapter: string;
  model: string | null;
  project: string;
  createdAt: string;
  wallMs: number | null;
  turns: number;
}

export interface TeamFactCounts {
  tasks: number;
  openTasks: number;
  unknownTasks: number;
  doneTasks: number;
  failedTasks: number;
  tasksWithDispatches: number;
  retryTasks: number;
  dispatches: number;
  staleDispatches: number;
}

export interface TeamFactWrite extends TeamFactCounts {
  teamId: string;
  basisUpdatedAt: string;
  updatedAt: string;
  project: string;
  createdAt: string;
}

/** Der fachliche Speicher der Statistik-Fakten; SQLite liegt dahinter (T112.125). */
export interface StatisticsStore {
  sessionBasis(id: string): { basisLastSeq: number; project: string; createdAt: string } | undefined;
  teamBasis(id: string): { basisUpdatedAt: string; project: string; createdAt: string } | undefined;
  /** Alle Fakten verwerfen (vor dem Neuaufbau). */
  clearFacts(): void;
  /** Eine Session atomar ersetzen: Fakt, Gate-Wartezeiten, Werkzeugzähler und Wiederanläufe. */
  writeSession(fact: SessionFactWrite, gates: readonly GateFactRow[], tools: readonly ToolFactRow[], recoveries: readonly RecoveryFactWrite[]): void;
  writeTeam(fact: TeamFactWrite): void;
  /** Räumt Session-Zeilen ohne Quelle weg; liefert die Zahl der entfernten Sessions. */
  prune(keepIds: readonly string[]): number;
  newestUpdate(): string | null;
  sliceValues(): { projects: string[]; hosts: string[]; harnesses: string[] };
  sessionRows(filter: FactFilter): SessionFactRow[];
  turnRows(filter: FactFilter): TurnFactRow[];
  gateRows(filter: FactFilter): GateFactRow[];
  toolRows(filter: FactFilter): ToolFactRow[];
  recoveryMs(filter: FactFilter): (number | null)[];
  anomalyRows(filter: FactFilter): AnomalyFactRow[];
  teamRows(filter: Pick<FactFilter, "project" | "since" | "until">): TeamFactCounts[];
}

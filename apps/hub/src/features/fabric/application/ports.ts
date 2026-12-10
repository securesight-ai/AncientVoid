import type { FabricProjectRecord } from "../domain/project-runtime.ts";

/**
 * EPIC-P106 T106.54: Häfen der Fabric-Fläche (Schnittplan).
 * Composition verdrahtet die Implementierungen in T106.55; bis dahin greifen
 * legacy.ts und Tests die Infrastruktur-Klassen direkt.
 */

/** JSON-Journal + Snapshot unter `<dataDir>/fabric` (K7). */
export interface FabricStore {
  readonly root: string;
  load(projectId: string): FabricProjectRecord | null;
  listProjectIds(): string[];
  put(record: FabricProjectRecord): void;
  reopen(): FabricStore;
}

/**
 * Entire-Verknüpfung aus Sicht der Observability (Typen analog contracts).
 * `FabricEntireAdapter` erfüllt das strukturell.
 */
export interface FabricEntire {
  readonly adapterStatus: "ready" | "unavailable" | "deferred";
}

/** Fingerprint-Digests (SHA-256 über kanonisches JSON). */
export interface FabricHash {
  digest(value: unknown): `sha256:${string}`;
}

/** Uhr für ISO-8601-UTC-Zeitstempel. */
export interface FabricClock {
  now(): string;
}

/** Strukturiertes Log ohne Hub-Logger-Import. */
export interface FabricLog {
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

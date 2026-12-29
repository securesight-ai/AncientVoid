import type { HarnessTarget } from "../sessions/identity.ts";

/**
 * Audit §4 states. A fallback must not be recorded as verified.
 * T5.1 / ADR-0012.
 */
export const SUPPORT_STATES = ["verified", "implemented-unverified", "missing", "blocked"] as const;
export type SupportState = (typeof SUPPORT_STATES)[number];

/** What this adapter itself does with sessions it did not start. */
export const NATIVE_DISCOVERY = ["read-only", "none"] as const;
export type NativeDiscovery = (typeof NATIVE_DISCOVERY)[number];

/** Whether this adapter resumes an existing native session id. */
export const NATIVE_RESUME = ["native", "none"] as const;
export type NativeResume = (typeof NATIVE_RESUME)[number];

export interface HarnessCatalogEntry {
  id: string;
  harness: HarnessTarget;
  /** Empty when there is no binary to probe (model endpoint, missing adapter). */
  command: string;
  args: readonly string[];
  discovery: SupportState;
  resume: SupportState;
  evidence: string;
  /** T5.5: arguments that continue a native session in this harness's own
   * terminal UI; `{id}` stands for the native session id. */
  openArgs?: readonly string[];
  /** Die Zeile mit der Version, wenn das Programm davor anderes schreibt (z. B. eine Python-Warnung mit „3.14“). */
  versionLine?: RegExp;
}

export interface HarnessInventoryEntry {
  id: string;
  harness: HarnessTarget;
  version: string | null;
  discovery: SupportState;
  resume: SupportState;
  evidence: string;
}

/**
 * Das Programm, das eine Adapter-Registrierung wirklich startet — mit eigenem Pfad aus der Konfiguration,
 * dem ACP-Preset oder dem Programm des Adapters. `command: null`: der Adapter startet kein eigenes Programm
 * (er liest nur vorhandene Sitzungen). Teil der Antwort von `GET /api/inventory`.
 */
export interface HarnessProgramEntry {
  /** Id der Registrierung, z. B. `zweites-konto`. */
  adapterId: string;
  /** Zeile im Harness-Katalog, z. B. `opencode`; null = keine. */
  harness: string | null;
  command: string | null;
  version: string | null;
  /** „Probe: 1.2.3.“, „Probe: binary missing.“ usw. */
  note: string;
}

/**
 * EPIC-P95 T95.2/T95.4 (ADR-0178 Nachtrag): ein Anbieterkonto, das der Hub selbst abfragt — Coding-Plan-Fenster
 * (`windows`) oder Guthaben (`balances`). `observedAt` ist der letzte gelungene Abruf; `error` steht daneben, wenn
 * der jüngste Versuch scheiterte.
 */
export interface AccountQuotaEntry {
  id: string;
  label: string;
  kind: "zai" | "deepseek";
  observedAt: string | null;
  error: string | null;
  windows: { id: string; utilization: number; resetsAt: string }[];
  balances: { currency: string; total: string }[];
  /** false: Der Anbieter nennt das Konto nicht nutzbar (Guthaben leer). */
  available: boolean | null;
}

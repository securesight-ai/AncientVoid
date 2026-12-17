import type { ScanBackendDecl, ScanTargetEntry, ScanToolDecl } from "@ancientvoid/contracts";
import type { ScanApprovals, ScanIo, ScanOperations } from "./ports.ts";

/**
 * EPIC-P112 T112.28: gemeinsame Typen von ScanService (geteilt mit service-backends / service-run).
 */

export interface ScanServiceConfig {
  /** Backend-URL (Übergang: HTTP-API des Decks); `null` = nicht angebunden. */
  backendUrl: string | null;
  /** ADR-0011: Secrets nur als Dateireferenz. */
  credentialsFile: string | null;
  enabled: boolean;
  /** Prüfzyklus — muss unter 60 s bleiben (K9). */
  probeIntervalMs: number;
  /** Hub-Job-Timeout > Backend-Timeout (300 s), sonst hängt der Job sichtbar statt still (K9). */
  timeoutMs: number;
  windowHours: number;
  /** Ziel-Allowliste (D5): die Sicherheitsgrenze, nicht die UI. */
  targets: ScanTargetEntry[];
  /** Deklarierte Tools (D4): riskante laufen nur über den Approval-Weg. */
  tools: ScanToolDecl[];
  /**
   * EPIC-P93: die Backends dieser Installation (die Weiche). Sind keine
   * deklariert, gilt `backendUrl` allein als Deck-Backend (P80, unverändert).
   */
  backends?: ScanBackendDecl[];
}

/** EPIC-P93: die Einstellungen, die der Dienst braucht (SettingsStore-Form). */
export interface ScanSettings {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

export interface ScanServiceDeps {
  /** Datei-/Crypto-/HTTP-I/O dieser Instanz — infrastructure liefert `createNodeScanIo()`. */
  io: ScanIo;
  approvals?: ScanApprovals;
  operations?: ScanOperations;
  /** EPIC-P93: der SettingsStore des Hubs (Schlüssel `pentest.backend.<id>.llmProfile`). */
  settings?: ScanSettings;
  logger?: { info(m: string): void; warn(m: string): void; error(m: string): void };
}

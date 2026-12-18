import type { AccessFindingKind } from "@ancientvoid/contracts";
import type { ScanItem } from "../domain/inventory.ts";
/**
 * EPIC-P106 T106.48 — die Häfen des Features `access` (ADR-0146). Gebunden wird
 * nur in `composition/access.ts`.
 * EPIC-P112 T112.40: AccessIo für Homedir (application ohne node:os).
 */
import type { AccessInventory, AccessState, NotificationDraft } from "@ancientvoid/contracts";

/**
 * Hafen für OS-Pfade — application kennt nur diesen Griff;
 * infrastructure bindet node:os.
 */
export interface AccessIo {
  homedir(): string;
}

/** Was eine Sitzung und die Routen über die Zugangsdatei wissen — Pfad und Namen, nie Werte. */
export interface AccessStateSource {
  state(): AccessState;
}

/** Die Überwachung, wie die Routen sie brauchen: Bestand lesen, auf Zuruf laufen. */
export interface AccessInventorySource {
  inventory(): AccessInventory;
  run(): Promise<void>;
}

/**
 * Wohin eine Zugangs-Meldung geht. Implementierung: der Hub-Meldungsfeed
 * (`sessions.pushHubNotification`, Fläche `notifications`), gebunden in der Composition.
 */
export type AccessNotify = (draft: NotificationDraft) => void;

interface AccessStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff der Überwachung — von der Composition mit `HubDatabase` erfüllt. */
export interface AccessWatchDb {
  prepare(sql: string): AccessStatement;
  exec(sql: string): void;
}

export interface AccessItemRecord {
  kind: AccessFindingKind;
  path: string;
  name: string;
  mode: string;
  /** Komma-getrennte Warnungen. */
  warnings: string;
  firstSeen: string;
}

export interface AccessScanRecord {
  baselineAt: string;
  lastRunAt: string;
  complete: boolean;
  unreadable: number;
}

/** Fachlicher Speicher der Zugangs-Inventur; SQLite liegt dahinter (T112.125). */
export interface AccessStore {
  scan(): AccessScanRecord | undefined;
  /** Die Orte, die beim letzten vollständigen Lauf noch da waren. */
  presentItems(): AccessItemRecord[];
  /** Nur Kennungen aller je gesehenen Orte, auch der inzwischen verschwundenen. */
  knownIdentities(): { kind: string; path: string; name: string }[];
  /** Ein Lauf atomar: bei vollständigem Lauf alles als fehlend markieren, Funde eintragen, Lauf notieren. */
  recordRun(items: readonly ScanItem[], complete: boolean, unreadable: number, now: string): void;
}

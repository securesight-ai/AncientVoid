/**
 * EPIC-P106 T106.48 — die Häfen des Features `access` (ADR-0146). Gebunden wird
 * nur in `composition/access.ts`.
 */
import type { AccessInventory, AccessState, NotificationDraft } from "@ancientvoid/contracts";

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

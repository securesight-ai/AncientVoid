import type { DesktopAppStart, DesktopAppsState } from "@ancientvoid/contracts";
import type { LauncherEnv, LauncherFile } from "../domain/launcher-entry.ts";

/** Ausgang eines Starts: gelaufen oder mit Grund abgebrochen. */
export type StartOutcome = { ok: true } | { ok: false; detail: string };

/**
 * EPIC-P125 (ADR-0167): Zugang des Features zum Rechner — Umgebung, Starter-Dateien und
 * Prozess-Start. Nur `infrastructure/` bindet ihn an node:*; die Umgebung liest jeder Aufruf neu,
 * weil der Starter sich ohne den Hub ändert.
 */
export interface LauncherIo {
  env(): LauncherEnv;
  /** Die `.desktop`-Dateien der Starter-Verzeichnisse in deren Reihenfolge; eine unlesbare Datei fehlt. */
  readEntries(): LauncherFile[];
  /** Liegt der Befehl im Pfad des Hub-Prozesses? */
  hasCommand(name: string): boolean;
  /**
   * Startet abgelöst, ohne Shell, ohne Eingabe. `ok`, wenn der Prozess läuft oder mit 0 endet;
   * `failed`, wenn er nicht startet oder gleich mit einem Fehler endet.
   */
  start(argv: readonly string[]): Promise<StartOutcome>;
}

/** Öffentliche Anwendungs-API des Feature apps. */
export interface DesktopAppsApi {
  state(): DesktopAppsState;
  start(id: string): Promise<DesktopAppStart>;
}

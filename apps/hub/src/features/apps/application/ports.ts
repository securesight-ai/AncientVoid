import type { DesktopAppStart, DesktopAppsState } from "@ancientvoid/contracts";
import type { LauncherEnv, LauncherFile } from "../domain/launcher-entry.ts";

/** Ausgang eines Starts: gelaufen oder mit Grund abgebrochen. */
export type StartOutcome = { ok: true } | { ok: false; detail: string };

/** Eine Symboldatei, wie der Browser sie zeigen darf. */
export type LauncherIcon = { data: Uint8Array; mime: string };

/**
 * EPIC-P125 (ADR-0167): Zugang des Features zum Rechner — Umgebung, Starter-Dateien, Symbole und
 * Prozess-Start. Nur `infrastructure/` bindet ihn an node:*; die Umgebung liest jeder Aufruf neu,
 * weil der Starter sich ohne den Hub ändert.
 */
export interface LauncherIo {
  env(): LauncherEnv;
  /** Die `.desktop`-Dateien der Starter-Verzeichnisse in deren Reihenfolge; eine unlesbare Datei fehlt. */
  readEntries(): LauncherFile[];
  /**
   * EPIC-P125 T125.5: die Symboldateien je Icon-Verzeichnis in der Ordnung des Starters — nur was der
   * Starter indiziert: Apps, Geräte und das allgemeine Programmsymbol, dazu die Pixmaps der Wurzel.
   */
  readIconFiles(): Promise<readonly (readonly string[])[]>;
  /** Liest eine Symboldatei; `null`, wenn sie fehlt, zu groß oder kein Bild ist. */
  readIcon(path: string): LauncherIcon | null;
  now(): number;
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
  /** EPIC-P125 T125.5: das Symbol eines Eintrags; `null` ohne Symbol oder bei unbekannter Kennung. */
  icon(id: string): Promise<LauncherIcon | null>;
}

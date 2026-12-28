/**
 * EPIC-P110 T110.10-T110.13: Dream-Cycle-Runner.
 * Führt die Prüfreihen aus, erzeugt Funde, führt Allowlist-Fixes aus und erzeugt Reports.
 */
import type { NetzStateReport } from "@ancientvoid/contracts";
import { fuehreAllePruefreihenAus, type PruefErgebnis, type DreamFund } from "./pruefereihen.ts";
import { darfAutoAusgefuehrtWerden, warumNichtAuto } from "./allowlist.ts";

/** Ein Fix, der ausgeführt wurde oder zur Freigabe ansteht. */
export interface DreamFix {
  /** Der Fund, der den Fix erfordert. */
  fund: DreamFund;
  /** Der Befehl, der ausgeführt werden soll. */
  befehl: string;
  /** Ob der Fix automatisch ausgeführt wurde. */
  autoAusgefuehrt: boolean;
  /** Ob der Fix zur Freigabe ansteht. */
  freigabeErforderlich: boolean;
  /** Der Grund, warum der Fix nicht automatisch ausgeführt wurde. */
  grundNichtAuto?: string;
  /** Die Ausgabe des Fixes (falls ausgeführt). */
  ausgabe?: string;
  /** Der Exit-Code des Fixes (falls ausgeführt). */
  exitCode?: number;
}

/** Ein Dream-Report. */
export interface DreamReport {
  /** Zeitstempel des Laufs. */
  zeitstempel: string;
  /** Die Prüfergebnisse. */
  ergebnisse: readonly PruefErgebnis[];
  /** Alle Funde. */
  funde: readonly DreamFund[];
  /** Alle Fixes. */
  fixes: readonly DreamFix[];
  /** Ob der Lauf erfolgreich war. */
  erfolgreich: boolean;
  /** Fehlermeldung, falls der Lauf fehlgeschlagen ist. */
  fehler?: string | undefined;
}

/**
 * Port für die Ausführung von Fixes.
 */
export interface DreamFixPort {
  /** Führt einen Fix auf einem Host aus. */
  fuehreAus(host: string, befehl: string): Promise<{ ausgabe: string; exitCode: number }>;
}

/**
 * Port für die Freigabe-Erstellung.
 */
export interface DreamFreigabePort {
  /** Erstellt eine Freigabe-Anfrage. */
  erstelle(fund: DreamFund, befehl: string): Promise<string>;
}

/**
 * Port für den Report-Versand.
 */
export interface DreamReportPort {
  /** Sendet den Report an das Vault. */
  sende(report: DreamReport): Promise<void>;
}

/**
 * Dependencies für den Dream-Cycle-Runner.
 */
export interface DreamRunnerDeps {
  /** Port für die Fix-Ausführung. */
  fix: DreamFixPort;
  /** Port für die Freigabe-Erstellung. */
  freigabe: DreamFreigabePort;
  /** Port für den Report-Versand. */
  report: DreamReportPort;
  /** Aktuelle Zeit. */
  now(): Date;
}

/**
 * Erstellt einen Dream-Cycle-Runner.
 */
export function createDreamRunner(deps: DreamRunnerDeps) {
  /**
   * Führt einen Dream-Lauf aus.
   */
  async function laufen(report: NetzStateReport): Promise<DreamReport> {
    const zeitstempel = deps.now().toISOString();
    const funde: DreamFund[] = [];
    const fixes: DreamFix[] = [];
    let erfolgreich = true;
    let fehler: string | undefined;

    try {
      // Alle Prüfreihen ausführen
      const ergebnisse = await fuehreAllePruefreihenAus(report);

      // Alle Funde sammeln
      for (const ergebnis of ergebnisse) {
        funde.push(...ergebnis.funde);
      }

      // Fixes verarbeiten
      for (const fund of funde) {
        const befehl = fund.fixBefehl ?? fund.manuellBefehl ?? "";
        if (!befehl) continue;

        if (darfAutoAusgefuehrtWerden(befehl)) {
          // Fix automatisch ausführen
          try {
            const { ausgabe, exitCode } = await deps.fix.fuehreAus(fund.host, befehl);
            fixes.push({
              fund,
              befehl,
              autoAusgefuehrt: true,
              freigabeErforderlich: false,
              ausgabe,
              exitCode,
            });
          } catch (error) {
            // Fehler beim Ausführen des Fixes
            fixes.push({
              fund,
              befehl,
              autoAusgefuehrt: false,
              freigabeErforderlich: true,
              grundNichtAuto: `Fehler beim Ausführen: ${error instanceof Error ? error.message : String(error)}`,
            });
          }
        } else {
          // Fix zur Freigabe erstellen
          const grundNichtAuto = warumNichtAuto(befehl) ?? "Unbekannter Grund";
          try {
            await deps.freigabe.erstelle(fund, befehl);
            fixes.push({
              fund,
              befehl,
              autoAusgefuehrt: false,
              freigabeErforderlich: true,
              grundNichtAuto,
            });
          } catch (error) {
            // Fehler beim Erstellen der Freigabe
            fixes.push({
              fund,
              befehl,
              autoAusgefuehrt: false,
              freigabeErforderlich: true,
              grundNichtAuto: `Fehler beim Erstellen der Freigabe: ${error instanceof Error ? error.message : String(error)}`,
            });
          }
        }
      }

      // Report erstellen
      const dreamReport: DreamReport = {
        zeitstempel,
        ergebnisse,
        funde,
        fixes,
        erfolgreich,
        fehler,
      };

      // Report senden
      await deps.report.sende(dreamReport);

      return dreamReport;
    } catch (error) {
      erfolgreich = false;
      fehler = error instanceof Error ? error.message : String(error);

      const dreamReport: DreamReport = {
        zeitstempel,
        ergebnisse: [],
        funde,
        fixes,
        erfolgreich,
        fehler,
      };

      return dreamReport;
    }
  }

  return { laufen };
}
/**
 * EPIC-P110 T110.10-T110.13: Composition für den Dream-Cycle.
 * Verdrahtet die Ports mit den Implementierungen.
 */
import type { HubDatabase } from "./db.ts";
import type { EventStore } from "../features/sessions/infrastructure/eventstore.ts";
import { createDreamRunner, type DreamRunnerDeps, type DreamFixPort, type DreamFreigabePort, type DreamReportPort } from "../features/netz/application/dream/runner.ts";
import type { DreamReport } from "../features/netz/application/dream/runner.ts";

/**
 * Dependencies für die Dream-Cycle-Composition.
 */
export interface DreamDeps {
  db: HubDatabase;
  events: EventStore;
  now(): Date;
}

/**
 * Erstellt einen Dream-Fix-Port über SSH.
 */
function createSSHFixPort(sshAusfuehren: (host: string, befehl: string) => Promise<string>): DreamFixPort {
  return {
    async fuehreAus(host: string, befehl: string): Promise<{ ausgabe: string; exitCode: number }> {
      try {
        const ausgabe = await sshAusfuehren(host, befehl);
        return { ausgabe, exitCode: 0 };
      } catch (error) {
        return {
          ausgabe: error instanceof Error ? error.message : String(error),
          exitCode: 1,
        };
      }
    },
  };
}

/**
 * Erstellt einen Dream-Freigabe-Port über die approvals-Tabelle.
 */
function createApprovalsFreigabePort(_db: HubDatabase): DreamFreigabePort {
  return {
    async erstelle(_fund: unknown, _befehl: string): Promise<string> {
      // TODO: Freigabe in der approvals-Tabelle erstellen
      // Für jetzt: Platzhalter
      const id = `dream-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      return id;
    },
  };
}

/**
 * Erstellt einen Dream-Report-Port für das Vault.
 */
function createVaultReportPort(): DreamReportPort {
  return {
    async sende(report: DreamReport): Promise<void> {
      // TODO: Report an das Vault senden
      // Für jetzt: Platzhalter
      console.log("Dream-Report:", report.zeitstempel, `${report.funde.length} Funde`);
    },
  };
}

/**
 * Verdrahtet den Dream-Cycle.
 */
export function wireDream(deps: DreamDeps) {
  // TODO: SSH-Port erstellen, wenn SSH-Quelle verfügbar
  const sshAusfuehren = async (_host: string, _befehl: string): Promise<string> => {
    // Für jetzt: Platzhalter
    throw new Error("SSH nicht konfiguriert");
  };

  const fix = createSSHFixPort(sshAusfuehren);
  const freigabe = createApprovalsFreigabePort(deps.db);
  const report = createVaultReportPort();

  const runnerDeps: DreamRunnerDeps = {
    fix,
    freigabe,
    report,
    now: deps.now,
  };

  const runner = createDreamRunner(runnerDeps);

  return {
    runner,
  };
}
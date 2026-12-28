/**
 * EPIC-P110 T110.10: Prüfreihen für den Traumzyklus.
 * Jede Reihe prüft einen bestimmten Aspekt des Systems und erzeugt Funde.
 */
import type { NetzStateReport } from "@ancientvoid/contracts";

/** Ein Fund einer Prüfreihe. */
export interface DreamFund {
  /** Reihe, die den Fund erzeugt hat. */
  reihe: string;
  /** Host, auf dem der Fund gemacht wurde. */
  host: string;
  /** Beschreibung des Fundes. */
  beschreibung: string;
  /** Schweregrad des Fundes. */
  level: "info" | "warn" | "crit";
  /** Ob der Fund automatisch behoben werden kann (Allowlist). */
  autoFix: boolean;
  /** Der Befehl, der zur Behebung ausgeführt würde (falls autoFix). */
  fixBefehl?: string;
  /** Der Befehl, der zur Behebung ausgeführt werden muss (falls nicht autoFix). */
  manuellBefehl?: string;
  /** Risiko der Behebung. */
  risiko: "hoch" | "mittel" | "niedrig";
  /** Rückweg (wie man die Änderung rückgängig macht). */
  rueckweg: string;
}

/** Ergebnis einer Prüfreihe. */
export interface PruefErgebnis {
  /** Die Prüfreihe. */
  reihe: string;
  /** Die Funde der Reihe. */
  funde: readonly DreamFund[];
  /** Ob die Reihe erfolgreich ausgeführt wurde. */
  erfolgreich: boolean;
  /** Fehlermeldung, falls die Reihe fehlgeschlagen ist. */
  fehler?: string;
}

/**
 * Prüfreihe 1: Disk (Plattenbelegung, RAID-Status).
 */
export async function pruefeDisk(report: NetzStateReport): Promise<PruefErgebnis> {
  const funde: DreamFund[] = [];

  for (const host of report.hosts) {
    for (const disk of host.disks) {
      if (disk.usedPercent >= 90) {
        funde.push({
          reihe: "disk",
          host: host.id,
          beschreibung: `Mount ${disk.mount} ist zu ${disk.usedPercent}% belegt (crit)`,
          level: "crit",
          autoFix: false,
          manuellBefehl: `df -h ${disk.mount}`,
          risiko: "mittel",
          rueckweg: "Keine automatische Behebung; manuell aufräumen",
        });
      } else if (disk.usedPercent >= 80) {
        funde.push({
          reihe: "disk",
          host: host.id,
          beschreibung: `Mount ${disk.mount} ist zu ${disk.usedPercent}% belegt (warn)`,
          level: "warn",
          autoFix: false,
          manuellBefehl: `df -h ${disk.mount}`,
          risiko: "niedrig",
          rueckweg: "Keine automatische Behebung; manuell aufräumen",
        });
      }
    }
  }

  return { reihe: "disk", funde, erfolgreich: true };
}

/**
 * Prüfreihe 2: Tote Dateien (/tmp/* > 2d, *.bak-* > 90d, leere Archive).
 */
export async function pruefeToteDateien(_report: NetzStateReport): Promise<PruefErgebnis> {
  const funde: DreamFund[] = [];

  // TODO: SSH-Zugriff auf die Hosts für die Dateisystem-Prüfung
  // Für jetzt: Platzhalter — würde SSH-Befehle ausführen wie:
  // find /tmp -type f -mtime +2
  // find / -name "*.bak-*" -mtime +90
  // find / -name "*.tar.gz" -size 0

  return { reihe: "tote_dateien", funde, erfolgreich: true };
}

/**
 * Prüfreihe 3: Dienste (failed Units, Exited > 7d).
 */
export async function pruefeDienste(report: NetzStateReport): Promise<PruefErgebnis> {
  const funde: DreamFund[] = [];

  for (const host of report.hosts) {
    for (const dienst of host.dienste) {
      if (dienst.status === "failed") {
        funde.push({
          reihe: "dienste",
          host: host.id,
          beschreibung: `Dienst ${dienst.name} ist fehlgeschlagen`,
          level: "crit",
          autoFix: false,
          manuellBefehl: `systemctl status ${dienst.id}`,
          risiko: "mittel",
          rueckweg: `systemctl restart ${dienst.id}`,
        });
      }
    }
  }

  return { reihe: "dienste", funde, erfolgreich: true };
}

/**
 * Prüfreihe 4: Logs (Journal > 1GB, *.log > 1GB, Docker-Log > 500MB).
 */
export async function pruefeLogs(_report: NetzStateReport): Promise<PruefErgebnis> {
  const funde: DreamFund[] = [];

  // TODO: SSH-Zugriff auf die Hosts für die Log-Prüfung
  // Für jetzt: Platzhalter — würde SSH-Befehle ausführen wie:
  // journalctl --disk-usage
  // find /var/log -name "*.log" -size +1G
  // find /var/lib/docker/containers -name "*.log" -size +500M

  return { reihe: "logs", funde, erfolgreich: true };
}

/**
 * Prüfreihe 5: Backups (Stempel, Restic, Dumps).
 */
export async function pruefeBackups(report: NetzStateReport): Promise<PruefErgebnis> {
  const funde: DreamFund[] = [];

  for (const host of report.hosts) {
    for (const backup of host.backups) {
      if (backup.lastOk === null) {
        funde.push({
          reihe: "backups",
          host: host.id,
          beschreibung: `Backup ${backup.id} hat keinen Stempel`,
          level: "warn",
          autoFix: false,
          manuellBefehl: `ls -la /pfad/zu/${backup.id}/.last-content-hash`,
          risiko: "niedrig",
          rueckweg: "Keine automatische Behebung",
        });
      }
    }
  }

  return { reihe: "backups", funde, erfolgreich: true };
}

/**
 * Prüfreihe 6: SSD-Pflege (EPIC-P110 T110.22).
 */
export async function pruefeSSDPflege(report: NetzStateReport): Promise<PruefErgebnis> {
  const funde: DreamFund[] = [];

  for (const host of report.hosts) {
    for (const datei of host.ssdDateien) {
      // Häufiges Lesen?
      if (datei.lesungenProWoche > 50) {
        funde.push({
          reihe: "ssd_pflege",
          host: host.id,
          beschreibung: `Datei ${datei.pfad} wird häufig gelesen (${datei.lesungenProWoche} Mal/Woche)`,
          level: "warn",
          autoFix: false,
          manuellBefehl: `cp ${datei.pfad} ${datei.pfad}.tmp && mv ${datei.pfad}.tmp ${datei.pfad}`,
          risiko: "niedrig",
          rueckweg: "Kein Rückweg nötig (Refresh ist sicher)",
        });
      }

      // Degradation?
      if (datei.degradationProzent !== null && datei.degradationProzent > 30) {
        funde.push({
          reihe: "ssd_pflege",
          host: host.id,
          beschreibung: `Datei ${datei.pfad} hat ${datei.degradationProzent.toFixed(1)}% Degradation`,
          level: "crit",
          autoFix: false,
          manuellBefehl: `cp ${datei.pfad} ${datei.pfad}.tmp && mv ${datei.pfad}.tmp ${datei.pfad}`,
          risiko: "niedrig",
          rueckweg: "Kein Rückweg nötig (Refresh ist sicher)",
        });
      }
    }
  }

  return { reihe: "ssd_pflege", funde, erfolgreich: true };
}

/**
 * Führt alle Prüfreihen aus und gibt die Ergebnisse zurück.
 */
export async function fuehreAllePruefreihenAus(report: NetzStateReport): Promise<readonly PruefErgebnis[]> {
  const ergebnisse = await Promise.all([
    pruefeDisk(report),
    pruefeToteDateien(report),
    pruefeDienste(report),
    pruefeLogs(report),
    pruefeBackups(report),
    pruefeSSDPflege(report),
  ]);

  return ergebnisse;
}
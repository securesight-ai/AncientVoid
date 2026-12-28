/**
 * EPIC-P110 T110.4 (ADR-0154, ADR-0173): Ist-Seite der Backups. Den letzten Erfolg meldet der Stempel auf dem
 * Host — die Zeit der Stempel-Datei aus dem Abzug — oder, für Restic, der jüngste Snapshot. Ein Backup ohne
 * beides hat keinen letzten Erfolg: `lastOk: null`, keinen Alarm.
 */
import type { NetzAbzugPort, NetzResticPort, NetzStempelPort } from "./ports.ts";

export function createNetzStempelPort(deps: { abzug: NetzAbzugPort; restic: NetzResticPort | null }): NetzStempelPort {
  return {
    // Aus einem stummen Abzug folgt für Backups nichts: Seine Stempel blieben, soweit er sie sah.
    get fehlendeQuellen(): readonly string[] {
      return deps.restic?.fehlendeQuellen ?? [];
    },
    lastOk(host, backup) {
      const stempel = deps.abzug.host(host).stempel.find((s) => s.kennung === backup);
      if (stempel?.zeitMs != null) return stempel.zeitMs;
      return deps.restic?.lastOk(host, backup) ?? null;
    },
  };
}
